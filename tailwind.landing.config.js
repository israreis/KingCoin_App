/** Estilos da landing. Depois de mudar classes em public/landing/*.html, rode `npm run build:landing`. */
module.exports = {
  content: ['./public/landing/*.html', './public/landing/landing.js'],
  darkMode: 'class',
  theme: { extend: { screens: { lgx: '1200px' } } },
};
