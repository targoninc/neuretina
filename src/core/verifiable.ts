export interface Verifiable {
  verify(): Promise<string>;
}
export function isVerifiable<T extends object>(provider: T): provider is T & Verifiable {
  return typeof (provider as Partial<Verifiable>).verify === "function";
}