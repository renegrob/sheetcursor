declare module "virtual:app-files" {
  const app: {version: string; files: Record<string, string>; sounds: Record<string, string>};
  // the SHA-256 of each file, by its path in the site; `sounds`: those that not everybody gets
  export default app;
}
