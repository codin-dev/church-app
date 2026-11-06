import base from './playwright.config';
export default { ...base, use: { ...base.use, baseURL: process.env.PW_BASE_URL ?? 'http://localhost:3102' }, webServer: undefined };
