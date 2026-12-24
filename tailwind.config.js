// Builds css/tailwind.css, the offline copy of the styles. The pages also load
// the Tailwind CDN when internet is available; this file keeps the app
// readable when it is not. Rebuild after adding new class names:
//   npx tailwindcss@3.4.17 -c tailwind.config.js -o css/tailwind.css --minify
module.exports = {
  content: ['./index.html', './js/**/*.js'],
  safelist: [
    // class names built at runtime, e.g. `bg-${color}-100`
    { pattern: /^(bg|text|border)-(slate|stone|gray|amber|emerald|rose|sky|blue|indigo|purple|violet|teal|orange|yellow|red|green)-(50|100|200|300|400|500|600|700|800|900)$/ },
  ],
  theme: {
    extend: {
      fontSize: { xs: ['13px', '18px'] }, // same in index.html
      colors: {
        brand: { 50: '#eff6ff', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 900: '#1e3a8a' },
      },
    },
  },
};
