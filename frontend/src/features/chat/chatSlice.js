import { createSlice, createAsyncThunk, nanoid } from "@reduxjs/toolkit";
import { api } from "../../api/client";

// One chat session per browser tab, kept for the lifetime of the app
const SESSION_ID = nanoid();

export const sendChatMessage = createAsyncThunk(
  "chat/send",
  async (message, { dispatch }) => {
    dispatch(chatSlice.actions.messageQueued(message));
    const response = await api.post("/chat", { session_id: SESSION_ID, message });
    return response;
  }
);

const chatSlice = createSlice({
  name: "chat",
  initialState: {
    sessionId: SESSION_ID,
    messages: [], // { id, role: 'user' | 'assistant', content }
    ledger: [], // { id, name, args, ts } - tool calls fired this session, receipt-style
    lastExtracted: null, // real-time extracted data from AI tools
    lastExtractedTool: null,
    status: "idle",
    error: null,
  },
  reducers: {
    messageQueued(state, action) {
      state.messages.push({ id: nanoid(), role: "user", content: action.payload });
      state.status = "loading";
    },
    clearLastExtracted(state) {
      state.lastExtracted = null;
      state.lastExtractedTool = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(sendChatMessage.fulfilled, (state, action) => {
        state.status = "succeeded";
        const { reply, tool_calls, extracted_data } = action.payload;
        if (reply) {
          state.messages.push({
            id: nanoid(),
            role: "assistant",
            content: reply,
            extractedData: extracted_data || null,
          });
        }
        const toolName = (tool_calls || [])[0]?.name || null;
        state.lastExtracted = extracted_data || null;
        state.lastExtractedTool = toolName;
        (tool_calls || []).forEach((tc) => {
          state.ledger.push({ id: nanoid(), name: tc.name, args: tc.args, ts: new Date().toISOString() });
        });
      })
      .addCase(sendChatMessage.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.error.message;
        state.messages.push({
          id: nanoid(),
          role: "assistant",
          content: "Sorry, I hit an error reaching the agent. Please try again.",
        });
      });
  },
});

export const { clearLastExtracted } = chatSlice.actions;

export default chatSlice.reducer;
