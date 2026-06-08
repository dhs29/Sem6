/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        writer: "#60a5fa",      // blue-400
        iterator: "#a78bfa",    // violet-400
        critic: "#f87171",      // red-400
        finalizer: "#34d399",   // emerald-400
        ink: "#0b0d12",
        panel: "#11141b",
        panelBorder: "#1f2430",
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
