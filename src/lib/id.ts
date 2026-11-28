let counter = 0;

const random = (): string => Math.random().toString(36).slice(2, 7);

/** Short, collision-safe id for strips, racks and flight plans. */
export const uid = (prefix = 'id'): string => {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}_${random()}`;
};
