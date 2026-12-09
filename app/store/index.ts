import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { useDispatch, useSelector } from "react-redux";
import pageEditor, { pageEditorActions } from "./pageEditor";

export type Mode = "system" | "light" | "dark";

const ui = createSlice({
  name: "ui",
  initialState: { mode: "system" as Mode, sidebarOpen: false, adminLang: "vi" },
  reducers: {
    setMode(s, a: PayloadAction<Mode>) { s.mode = a.payload; },
    toggleSidebar(s, a: PayloadAction<boolean | undefined>) { s.sidebarOpen = a.payload ?? !s.sidebarOpen; },
    setAdminLang(s, a: PayloadAction<string>) { s.adminLang = a.payload; },
  },
});

const editor = createSlice({
  name: "editor",
  initialState: { aiOpen: false, dirty: false, activeLang: "vi", preview: false },
  reducers: {
    toggleAi(s, a: PayloadAction<boolean | undefined>) { s.aiOpen = a.payload ?? !s.aiOpen; },
    setDirty(s, a: PayloadAction<boolean>) { s.dirty = a.payload; },
    setActiveLang(s, a: PayloadAction<string>) { s.activeLang = a.payload; },
    togglePreview(s) { s.preview = !s.preview; },
  },
});

/** ref: khoá trong sổ hàm "Thử lại" của app Telegram (hàm không lưu được trong Redux) */
type Toast = { id: number; kind: "ok" | "error" | "info"; text: string; ref?: number };
let seq = 0;
const toasts = createSlice({
  name: "toasts",
  initialState: [] as Toast[],
  reducers: {
    push: { reducer(s, a: PayloadAction<Toast>) { s.push(a.payload); }, prepare: (kind: Toast["kind"], text: string, ref?: number) => ({ payload: { id: ++seq, kind, text, ref } }) },
    dismiss(s, a: PayloadAction<number>) { return s.filter((t) => t.id !== a.payload); },
  },
});

export const actions = { ...ui.actions, ...editor.actions, toast: toasts.actions.push, dismissToast: toasts.actions.dismiss };
export const pe = pageEditorActions;

export function makeStore(preloaded?: { ui?: Partial<ReturnType<typeof ui.reducer>> }) {
  return configureStore({
    reducer: { ui: ui.reducer, editor: editor.reducer, toasts: toasts.reducer, pageEditor },
    preloadedState: preloaded?.ui ? { ui: { ...ui.getInitialState(), ...preloaded.ui } } : undefined,
  });
}
export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
