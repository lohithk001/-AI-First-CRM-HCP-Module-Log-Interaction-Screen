import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { api } from "../../api/client";

export const fetchInteractions = createAsyncThunk("interactions/fetchAll", async () => {
  return api.get("/interactions");
});

export const fetchHcpHistory = createAsyncThunk("interactions/fetchHistory", async (hcpName) => {
  const data = await api.get(`/interactions/hcp/${encodeURIComponent(hcpName)}/history`);
  return data.result;
});

export const createInteraction = createAsyncThunk("interactions/create", async (payload, { dispatch }) => {
  const created = await api.post("/interactions", payload);
  dispatch(fetchInteractions());
  return created;
});

export const editInteraction = createAsyncThunk(
  "interactions/edit",
  async ({ id, updates }, { dispatch }) => {
    const updated = await api.put(`/interactions/${id}`, updates);
    dispatch(fetchInteractions());
    return updated;
  }
);

export const deleteInteraction = createAsyncThunk(
  "interactions/delete",
  async (id, { dispatch }) => {
    await api.del(`/interactions/${id}`);
    dispatch(fetchInteractions());
  }
);

export const runComplianceCheck = createAsyncThunk(
  "interactions/complianceCheck",
  async (id, { dispatch }) => {
    const result = await api.post(`/interactions/${id}/compliance-check`, {});
    dispatch(fetchInteractions());
    return result;
  }
);

export const createFollowUp = createAsyncThunk(
  "interactions/createFollowUp",
  async ({ id, dueDate, description }) => {
    const params = new URLSearchParams({ due_date: dueDate, description });
    return api.post(`/interactions/${id}/follow-up?${params.toString()}`, {});
  }
);

const interactionsSlice = createSlice({
  name: "interactions",
  initialState: {
    items: [],
    hcpHistory: null,
    status: "idle", // idle | loading | succeeded | failed
    error: null,
    lastCreated: null,
    selectedInteraction: null,
  },
  reducers: {
    clearHcpHistory(state) {
      state.hcpHistory = null;
    },
    setSelectedInteraction(state, action) {
      state.selectedInteraction = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInteractions.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchInteractions.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.items = action.payload;
        if (state.selectedInteraction) {
          const latest = action.payload.find((item) => item.id === state.selectedInteraction.id);
          if (latest) {
            state.selectedInteraction = latest;
          } else {
            state.selectedInteraction = null;
          }
        }
      })
      .addCase(fetchInteractions.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.error.message;
      })
      .addCase(fetchHcpHistory.fulfilled, (state, action) => {
        state.hcpHistory = action.payload;
      })
      .addCase(createInteraction.fulfilled, (state, action) => {
        state.lastCreated = action.payload;
      });
  },
});

export const { clearHcpHistory, setSelectedInteraction } = interactionsSlice.actions;
export default interactionsSlice.reducer;
