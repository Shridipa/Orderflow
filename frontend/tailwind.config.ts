import type { Config } from "tailwindcss";
const config: Config = { content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"], theme: { extend: { colors: { forest: {50:"#eff7f1",700:"#245c3a",800:"#194b2d",900:"#123b25"} }, boxShadow: { soft:"0 8px 30px rgba(20,50,30,.06)" } } }, plugins: [] };
export default config;
