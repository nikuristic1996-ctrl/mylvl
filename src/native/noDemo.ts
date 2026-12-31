/** Stands in for native/demo/demoBackend.ts in builds with a real project, so their bundle contains no demo account. */
export const DEMO_URL = "";
export const DEMO_EMAIL = "";
export const DEMO_PASSWORD = "";
export const createDemoBackend = (): typeof fetch => { throw new Error("This build has no demo backend."); };
