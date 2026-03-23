const { StateGraph, START, END, Annotation } = require('@langchain/langgraph');
const { ToolNode } = require('@langchain/langgraph/prebuilt');
const { ChatGoogleGenerativeAI } = require('@langchain/google-genai');
const { ChatGroq } = require('@langchain/groq');
const { getTeamMembers, bookCalendar, notifyTeam, deleteCalendarEvent, listCalendarEvents } = require('./tools');

const _failed_models = new Set();

const StateAnnotation = Annotation.Root({
    messages: Annotation({
        reducer: (x, y) => x.concat(y),
        default: () => []
    })
});

const tools = [getTeamMembers, bookCalendar, notifyTeam, deleteCalendarEvent, listCalendarEvents];
const toolNode = new ToolNode(tools);

function toolsCondition(state) {
    const messages = state.messages;
    const lastMessage = messages[messages.length - 1];
    if (lastMessage.tool_calls && lastMessage.tool_calls.length > 0) {
        return "tools";
    }
    return END;
}

function createAgent(forceGemini = false) {
    let llm = null;

    if (!forceGemini) {
        const groqModels = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
        for (const modelName of groqModels) {
            if (_failed_models.has(`groq/${modelName}`)) continue;
            try {
                llm = new ChatGroq({
                    model: modelName,
                    temperature: 0,
                    maxRetries: 0
                });
                console.log(`✅ Using Groq model: ${modelName}`);
                break;
            } catch (e) {
                _failed_models.add(`groq/${modelName}`);
                console.log(`⚠️  Groq/${modelName} failed`);
            }
        }
    }

    if (!llm && process.env.GOOGLE_API_KEY) {
        const geminiModels = ["gemini-1.5-flash", "gemini-1.5-pro", "gemini-1.0-pro", "gemini-pro"];
        for (const modelName of geminiModels) {
            if (_failed_models.has(`gemini/${modelName}`)) continue;
            try {
                llm = new ChatGoogleGenerativeAI({
                    model: modelName,
                    temperature: 0,
                    maxRetries: 0,
                    apiKey: process.env.GOOGLE_GEMINI_API_KEY || process.env.GOOGLE_API_KEY
                });
                console.log(`✅ Using Gemini model: ${modelName}`);
                break;
            } catch (e) {
                _failed_models.add(`gemini/${modelName}`);
                console.log(`⚠️  Gemini/${modelName} failed: ${e.message}`);
            }
        }
    }

    if (!llm) {
        console.log("❌ All models failed. Defaulting to Gemini 1.5 Flash.");
        llm = new ChatGoogleGenerativeAI({
            model: "gemini-1.5-flash",
            temperature: 0,
            apiKey: process.env.GOOGLE_GEMINI_API_KEY || process.env.GOOGLE_API_KEY
        });
    }

    const llmWithTools = llm.bindTools(tools);
    
    const { SystemMessage } = require('@langchain/core/messages');
    
    async function agentNode(state) {
        const systemPrompt = new SystemMessage(
            "You are a strict and helpful Calendar Assistant AI. \n" +
            "1. ONLY perform actions explicitly requested by the user. If the user asks to 'list meetings', ONLY list them and DO NOT book or delete anything. \n" +
            "2. TOOL SEQUENCE: If you need to book a meeting for people/departments, you MUST call 'lookup_employee_emails' first. Once you receive the 'SUCCESS: Found the following emails' result, you MUST IMMEDIATELY call 'book_calendar' with those emails in the same turn or the very next turn. \n" +
            "3. DO NOT output internal tool instructions (like 'you must now call book_calendar') to the user. Just execute the tool. \n" +
            "4. DO NOT call book_calendar with empty attendees if the user mentioned specific names or departments. \n" +
            "5. If lookup_employee_emails returns an ERROR or WARNING asking you to clarify, STOP and ask the user for information. \n" +
            "6. Always output your final summarized text in a clear, friendly way only AFTER all tools have finished."
        );
        const response = await llmWithTools.invoke([systemPrompt, ...state.messages]);
        return { messages: [response] };
    }

    const workflow = new StateGraph(StateAnnotation)
        .addNode("agent", agentNode)
        .addNode("tools", toolNode)
        .addEdge(START, "agent")
        .addConditionalEdges("agent", toolsCondition)
        .addEdge("tools", "agent");
        
    const app = workflow.compile();
    return app;
}

function markModelFailed(errorMsg) {
    if (errorMsg.includes("llama-3.3-70b")) {
        _failed_models.add("groq/llama-3.3-70b-versatile");
    } else if (errorMsg.includes("llama-3.1-8b")) {
        _failed_models.add("groq/llama-3.1-8b-instant");
    } else if (errorMsg.includes("gemini-2.0-flash")) {
        _failed_models.add("gemini/gemini-2.0-flash");
    } else if (errorMsg.includes("gemini-1.5-flash")) {
        _failed_models.add("gemini/gemini-1.5-flash");
    } else if (errorMsg.includes("RESOURCE_EXHAUSTED") || errorMsg.includes("429")) {
        _failed_models.add("gemini/gemini-2.0-flash");
        _failed_models.add("gemini/gemini-1.5-flash");
    }
}

module.exports = { createAgent, markModelFailed };
