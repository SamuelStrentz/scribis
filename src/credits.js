// Petite fenêtre « À propos » au centre de l'écran : crédits de Scribis et du groupe Isara.
import { t } from './i18n.js';
import logo from './assets/logo.png';
import './styles/credits.css';

<<<<<<< HEAD
import isara from './assets/isara.png';
=======
const ISARA = `\<svg version="1.0" xmlns="http\://www\.w3.org/2000/svg"

&#x20;width="512.000000pt" height="512.000000pt" viewBox="0 0 512.000000 512.000000"

&#x20;preserveAspectRatio="xMidYMid meet">\<g transform="translate(0.000000,512.000000) scale(0.100000,-0.100000)"

fill="#000000" stroke="none">

\<path d="M1195 5113 c-583 -55 -1053 -484 -1172 -1070 -17 -82 -18 -183 -18

-1483 0 -1548 -4 -1452 66 -1663 128 -383 442 -698 824 -825 216 -71 114 -67

1665 -67 1304 0 1401 1 1483 18 477 97 855 426 1005 874 71 210 67 114 67

1663 0 1304 -1 1401 -18 1483 -109 537 -490 925 -1032 1050 -89 21 -109 21

-1460 23 -753 0 -1388 -1 -1410 -3z m456 -1342 c114 -44 222 -125 340 -258 84

-94 151 -143 197 -143 57 0 99 29 200 137 154 165 290 257 421 284 88 18 235

7 309 -23 118 -49 174 -90 312 -230 74 -75 149 -143 167 -152 72 -36 128 -14

228 89 72 75 96 91 155 104 93 21 195 -30 240 -120 27 -52 27 -137 0 -189 -52

-102 -251 -268 -373 -310 -111 -39 -251 -43 -353 -10 -118 38 -210 105 -362

261 -145 150 -188 171 -265 133 -18 -9 -93 -77 -167 -153 -80 -79 -159 -150

-193 -170 -214 -126 -409 -126 -625 0 -34 20 -110 88 -187 166 -143 144 -182

173 -236 173 -44 0 -126 -56 -182 -124 -111 -134 -300 -116 -378 35 -26 51

-25 137 1 189 60 119 252 269 410 322 78 26 261 20 341 -11z m-42 -868 c129

-35 232 -108 391 -276 129 -136 177 -159 253 -121 18 9 93 77 167 153 80 79

159 150 193 170 214 126 409 126 625 0 34 -20 110 -88 187 -166 143 -144 182

-173 236 -173 42 0 130 58 173 115 60 78 145 112 234 94 132 -27 210 -180 153

-304 -25 -56 -154 -184 -244 -243 -100 -66 -180 -93 -292 -99 -198 -11 -351

67 -549 280 -72 78 -114 114 -153 133 l-53 27 -47 -18 c-37 -14 -75 -47 -173

-148 -135 -139 -219 -202 -326 -244 -62 -24 -82 -27 -189 -27 -107 0 -127 3

-189 27 -99 39 -189 103 -286 203 -141 146 -173 173 -219 191 -43 17 -44 16

-96 -11 -29 -15 -81 -57 -116 -93 -74 -76 -124 -103 -194 -103 -157 0 -261

163 -196 306 35 77 181 214 299 280 121 68 273 85 411 47z m45 -893 c86 -33

182 -101 282 -201 52 -51 94 -97 94 -101 0 -4 27 -28 61 -53 106 -78 152 -63

302 96 201 214 340 290 532 290 195 0 339 -79 538 -296 138 -149 193 -166 293

-92 33 24 71 60 86 79 55 72 144 105 231 86 37 -8 61 -22 97 -57 55 -52 76

-109 66 -179 -8 -59 -27 -92 -97 -167 -208 -222 -451 -294 -681 -201 -111 45

-170 89 -303 224 -170 174 -216 198 -295 151 -19 -11 -89 -76 -155 -144 -191

-196 -328 -268 -510 -269 -183 -1 -315 69 -510 269 -66 68 -136 133 -155 144

-71 42 -129 21 -234 -85 -89 -90 -123 -108 -201 -108 -66 1 -105 16 -149 60

-46 47 -60 83 -60 154 0 83 15 111 112 210 128 129 267 205 402 219 82 8 185

-4 254 -29z"/>

\</g>

\</svg>`;
>>>>>>> a5c9ed9578f1ff18fcff1df13ca1db80c04515c0

export function showCredits(version) {
  if (document.querySelector('.crd-back')) return;
  const back = document.createElement('div');
  back.className = 'crd-back';
  back.innerHTML = `<div class="crd" role="dialog" aria-modal="true">
    <img class="crd-logo" src="${logo}" alt="">
    <div class="crd-name">Scribis</div>
    <div class="crd-ver">${t('Version')} ${version}</div>
    <p class="crd-text">${t('Tous droits réservés à Samuel Strentz et Noémie Hudry.')}</p>
    <div class="crd-sep"></div>
    <div class="crd-isara"><img class="crd-isara-logo" src="${isara}" alt="Isara"><div><b>${t('Une application du groupe Isara')}</b><span>${t('Isara fait des applications locales pour dépanner la vie des gens.')}</span></div></div>
    <button class="btn-primary crd-ok">${t('Fermer')}</button>
  </div>`;
  document.body.appendChild(back);
  const close = () => { back.classList.remove('in'); setTimeout(() => back.remove(), 160); document.removeEventListener('keydown', key, true); };
  const key = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('.crd-ok')) close(); });
  requestAnimationFrame(() => back.classList.add('in'));
}
