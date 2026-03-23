require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { HumanMessage } = require('@langchain/core/messages');
const { createAgent, markModelFailed } = require('./agent');

const app = express();
app.use(cors());
app.use(express.json());

app.post('/api/chat', async (req, res) => {
    if (!process.env.GROQ_API_KEY && !process.env.GOOGLE_API_KEY && !process.env.GOOGLE_GEMINI_API_KEY) {
        return res.json({ error: "No API keys configured", logs: [] });
    }

    const { message } = req.body;
    let _input = { messages: [new HumanMessage(message)] };
    
    let lastError = null;
    
    for (let attempt = 0; attempt < 5; attempt++) {
        let logs = [];
        try {
            const agent = createAgent();
            let finalResponse = "";

            const stream = await agent.stream(_input, { streamMode: "values" });
            
            for await (const event of stream) {
                const messages = event.messages;
                const lastMessage = messages[messages.length - 1];
                
                if (lastMessage._getType() === "human") {
                    logs.push({ type: "human", content: lastMessage.content });
                } else if (lastMessage._getType() === "ai") {
                    if (lastMessage.tool_calls && lastMessage.tool_calls.length > 0) {
                        for (const call of lastMessage.tool_calls) {
                            logs.push({
                                type: "thought",
                                content: `Deciding to use tool: ${call.name}() with args ${JSON.stringify(call.args)}`
                            });
                        }
                    }
                    if (lastMessage.content) {
                        finalResponse = lastMessage.content;
                    }
                } else if (lastMessage._getType() === "tool") {
                    logs.push({
                        type: "tool_result",
                        content: `Result from ${lastMessage.name}: ${lastMessage.content}`
                    });
                }
            }

            if (finalResponse) {
                logs.push({ type: "ai_final", content: `Final Decision: ${finalResponse}` });
            }

            return res.json({ logs, response: finalResponse });
            
        } catch (e) {
            lastError = e.message || String(e);
            console.log(`ERROR in /api/chat (attempt ${attempt+1}): ${lastError.substring(0, 150)}`);
            
            markModelFailed(lastError);
            console.log("⚠️  Model blacklisted, retrying with next available model...");
        }
    }
    
    let errorMsg = lastError || "Unknown error";
    let friendly = "Server error: " + errorMsg;
    if (errorMsg.toLowerCase().includes("rate limit") || errorMsg.includes("429")) {
        friendly = "All AI models are currently rate limited. Please wait a few minutes and try again.";
    }
    
    return res.json({
        logs: [{ type: "error", content: friendly }],
        response: "",
        error: friendly
    });
});

const PORT = 8000;
app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
