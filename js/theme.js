// uBMS theme: the one place for the main colour, page background and corner
// sizes. Read by index.html (Tailwind in the browser) and by tailwind.config.js
// (the offline copy). After a change run: npm run build:css
// Colours have one meaning: brand = main action, link, selected, approved or in
// work; amber = waiting; emerald = delivered or paid; rose = rejected or
// overdue; slate = cancelled, draft and plain text.
(function () {
  var theme = {
    fontSize: { xs: ['13px', '18px'] },
    colors: {
      page: '#f5f7fa',
      brand: {
        50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6',
        600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554'
      }
    },
    // buttons and inputs 8px, cards and windows 12px
    borderRadius: { md: '6px', lg: '8px', xl: '8px', '2xl': '12px', '3xl': '12px' }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = theme;
  else window.uBMSTheme = theme;
})();
