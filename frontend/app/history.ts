import { Draft, items, switchItem } from "./editor";

export function sameDraft(a: Draft, b: Draft) {
  // The API can reorder keys and materialize default fields on save.
  return (
    a.title === b.title &&
    a.product === b.product &&
    (a.series?.shared ?? true) === (b.series?.shared ?? true) &&
    JSON.stringify(a.series?.areas ?? {}) ===
      JSON.stringify(b.series?.areas ?? {}) &&
    JSON.stringify(items(a)) === JSON.stringify(items(b))
  );
}

export function beginEditing(draft: Draft) {
  return { draft, past: [] as Draft[], future: [] as Draft[], grouping: false };
}

type Action =
  | { type: "edit"; patch: Partial<Draft>; continuous: boolean }
  | { type: "browse"; id: string }
  | { type: "saved" | "load"; draft: Draft }
  | { type: "undo" | "redo" | "boundary" };

export function editHistory(
  state: ReturnType<typeof beginEditing>,
  action: Action,
) {
  const { draft, past, future, grouping } = state;
  switch (action.type) {
    case "boundary":
      return grouping ? { ...state, grouping: false } : state;
    case "saved":
      return { ...state, draft: action.draft, grouping: false };
    case "browse":
      if (action.id === draft.product) return state;
      return {
        ...state,
        draft: { ...draft, ...switchItem(draft, action.id) },
        grouping: false,
      };
    case "load":
      return {
        ...beginEditing(action.draft),
        past: [...past.slice(-39), draft],
      };
    case "edit": {
      const next = { ...draft, ...action.patch };
      if (sameDraft(draft, next)) return state;
      return {
        draft: next,
        past:
          grouping && action.continuous ? past : [...past.slice(-39), draft],
        future: [],
        grouping: action.continuous,
      };
    }
    case "undo":
    case "redo": {
      const back = action.type === "undo";
      const previous = (back ? past : future).at(-1);
      if (!previous) return state;
      return {
        draft: { ...previous, version: draft.version },
        past: back ? past.slice(0, -1) : [...past, draft],
        future: back ? [...future, draft] : future.slice(0, -1),
        grouping: false,
      };
    }
  }
}
