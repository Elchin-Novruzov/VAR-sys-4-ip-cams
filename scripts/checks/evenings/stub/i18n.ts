export const useLang = () => "en";
const T = (key: string, vars?: Record<string, unknown>) => key + (vars ? JSON.stringify(vars) : "");
export const useT = () => T;
