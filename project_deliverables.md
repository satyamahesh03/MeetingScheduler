# Autonomous Multi-Step AI Agent - Project Deliverables

## 1. Agent Architecture
The architecture is built on a **Node.js/Express backend** connected to a **React (Vite) frontend**. The core agent logic uses the **LangGraph** framework to create a stateful, cyclical execution graph based on the ReAct (Reason + Act) prompting methodology.

- **Frontend (React)**: Captures user input (e.g., "Book a meeting with the engineering team") and displays a live stream of the agent's internal thought processes, tool executions, and final responses.
- **Backend (Express)**: Manages API communication and rate-limit handling (Seamless failover across 4 different AI models). 
- **LLM Engine (Groq/Gemini)**: Acts as the "Brain" of the agent. It is bound to specific rigid tool schemas.
- **Tools/APIs**: 
  1. `lookup_employee_emails`: A local mock database searcher.
  2. `book_calendar`: A Calendar API integration (Google Calendar).
  3. `notify_team`: A mock Notification API integration (Slack/Email).
  4. `delete_calendar_event` / `list_calendar_events`: Extra CRUD calendar tools.

## 2. Execution Workflow
When the user submits the task ***"Book meeting and notify team"***, the agent follows this workflow:

1. **Task Ingestion**: The input is passed to the Agent Graph as a `HumanMessage`.
2. **Reasoning & Decomposition (Thought)**: The LLM analyzes the prompt, realizes it needs to book a meeting, but recognizes it first needs attendee emails.
3. **Execution 1 (Tool Usage)**: The LLM calls `lookup_employee_emails` with the requested name/department.
4. **Feedback loop (Retry Mechanism)**: 
   - *If emails are missing/invalid*: The tool returns an explicit `ERROR` forcing the LLM to stop and ask the user for clarification.
   - *If emails are found*: Returns the emails directly.
5. **Execution 2 (Tool Usage)**: The LLM calls `book_calendar` with the retrieved emails and the requested time.
6. **Execution 3 (Tool Usage)**: Upon successful calendar booking, the LLM calls `notify_team` to send a slack/email notification to the invited users.
7. **Finalization**: The graph reaches the `END` state, and the LLM streams a final human-readable summary back to the user.

## 3. Logical Steps & Pseudo-Code

```pseudo
function execute_agent_task(user_prompt):
    state = initialize_state(user_prompt)
    
    // Inject strict system instructions protecting against hallucinations
    system_prompt = "You are an AI Calendar Agent. Use valid tools. Validate emails before booking."
    state.append(system_prompt)
    
    while True:
        // Step 1: LLM Reasoning
        llm_response = LLM.invoke(state.messages, available_tools)
        state.append(llm_response)
        
        // Step 2: Check if task is finished
        if not llm_response.has_tool_calls():
            break // Exit loop, task complete
            
        // Step 3: Execute Tools & Feedback Loop
        for tool_call in llm_response.tool_calls:
            try:
                result = execute_tool(tool_call.name, tool_call.args)
                state.append({ role: "tool", content: result })
            except Exception as e:
                // Feedback/Retry Mechanism
                state.append({ role: "tool", content: f"ERROR: {e.details}. Please correct and retry." })
    
    // Step 4: Output Final Result
    return llm_response.content

function execute_tool(name, args):
    if name == "lookup_employee_emails":
        emails = search_database(args.names_or_departments)
        if emails.missing():
            return "WARNING: Missing email. Ask the user."
        return emails
        
    if name == "book_calendar":
        if args.attendees.contains_invalid_emails():
            return "ERROR: Invalid emails. You must fix this."
        return calendar_api.insert(args)
        
    if name == "notify_team":
        return notification_api.send(args.message)
```
