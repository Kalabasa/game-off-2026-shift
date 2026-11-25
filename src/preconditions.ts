export const Preconditions = {
  require<T>(value: T | null | undefined): T {
    if (value == null) throw new Error(`Required value is ${value}`);
    return value;
  },
};
