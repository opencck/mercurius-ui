// The shape of a line of a list to pick from, shared by PickList and the library built on it: a type in a .ts file
// is read the same by the compiler and the linter.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)

/** One line to pick: `detail` is dim and found by the search too, `dot` marks what is on screen already. */
export type PickItem = { id: string; label: string; icon?: string; detail?: string; unread?: number; working?: boolean; asks?: boolean; dot?: boolean };
export type PickSection = { title?: string; items: PickItem[] };
