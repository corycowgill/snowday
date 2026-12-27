/** troika-three-text ships types but does not point its package.json at them; this covers what the UI uses. */
declare module 'troika-three-text' {
  export function configureTextBuilder(config: Record<string, unknown>): void;
  export function getTextRenderInfo(args: Record<string, unknown>, cb: (info: unknown, error?: Error) => void): void;
}
