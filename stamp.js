const FONT_FAMILIES = {
  serif: "'Songti SC','STSong','SimSun',serif",
  sans: "'PingFang SC','Microsoft YaHei','Noto Sans CJK SC',sans-serif",
  calligraphy: "'KaiTi','STKaiti','KaiTi_GB2312',serif",
};

const TYPE_LABELS = { circle: "圆形章", ellipse: "椭圆章", square: "方形章", personal: "姓名私章" };
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function escapeXml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  })[character]);
}

export function validateStampConfig(config) {
  const errors = {};
  const primary = String(config.type === "circle" || config.type === "ellipse" ? config.organization : config.personalName || "").trim();
  if (!primary) errors.primary = "请先填写印章主文字。";
  if (primary.length > (config.type === "circle" || config.type === "ellipse" ? 24 : 8)) errors.primary = "文字长度超出允许范围。";
  if (/[\u0000-\u001f\u007f]/.test(primary)) errors.primary = "请移除换行或控制字符。";
  const code = String(config.securityCode || "");
  if (code.length > 18) errors.code = "辅助编号最多 18 个字符。";
  if (/[\u0000-\u001f\u007f]/.test(code)) errors.code = "辅助编号不能包含换行。";
  if (!COLOR_RE.test(config.color || "")) errors.color = "请选择有效的颜色。";
  return { valid: Object.keys(errors).length === 0, errors };
}

function starPoints(cx, cy, outer, inner, points = 5, rotation = -90) {
  const coordinates = [];
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = ((rotation + index * 180 / points) * Math.PI) / 180;
    coordinates.push(`${(cx + Math.cos(angle) * radius).toFixed(2)},${(cy + Math.sin(angle) * radius).toFixed(2)}`);
  }
  return coordinates.join(" ");
}

function symbolMarkup(symbol, color, size, text, font) {
  const safeText = escapeXml(text || "印");
  const common = `fill="${color}"`;
  if (symbol === "none") return "";
  if (symbol === "text") return `<text x="256" y="275" text-anchor="middle" font-family="${font}" font-size="${Math.min(size * 0.64, 62)}" font-weight="600" ${common}>${safeText}</text>`;
  if (symbol === "diamond") return `<path d="M256 ${256-size/2} L${256+size/2} 256 L256 ${256+size/2} L${256-size/2} 256 Z" ${common}/>`;
  if (symbol === "circle") return `<circle cx="256" cy="256" r="${size / 2}" ${common}/>`;
  if (symbol === "flower") {
    return `<g transform="translate(256 256)" ${common}>${Array.from({ length: 6 }, (_, index) => `<ellipse cx="0" cy="${-size * 0.24}" rx="${size * 0.105}" ry="${size * 0.26}" transform="rotate(${index * 60})"/>`).join("")}<circle r="${size * 0.1}"/></g>`;
  }
  return `<polygon points="${starPoints(256, 256, size / 2, size * 0.22)}" ${common}/>`;
}

function textAlongPath(text, pathId, fontSize, color, font, spacing, maxWidth) {
  const safeText = escapeXml(text);
  if (!safeText) return "";
  const estimatedLength = [...String(text)].reduce((total, character) => total + (/^[\x00-\xff]$/.test(character) ? 0.58 : 1), 0) * fontSize + Math.max(0, [...String(text)].length - 1) * spacing;
  const fittedFontSize = Math.max(13, Math.min(fontSize, fontSize * Math.min(1, maxWidth / Math.max(estimatedLength, 1))));
  return `<text fill="${color}" font-family="${font}" font-size="${fittedFontSize.toFixed(2)}" font-weight="600" letter-spacing="${spacing}" text-anchor="middle"><textPath href="#${pathId}" startOffset="50%">${safeText}</textPath></text>`;
}

export function renderStampSvg(config) {
  const validation = validateStampConfig(config);
  const color = COLOR_RE.test(config.color || "") ? config.color : "#bd342e";
  const font = FONT_FAMILIES[config.fontFamily] || FONT_FAMILIES.serif;
  const size = Math.max(200, Math.min(1200, Number(config.size) || 512));
  const line = Math.max(2, Math.min(16, Number(config.borderWidth) || 7));
  const mainText = String(config.type === "circle" || config.type === "ellipse" ? config.organization || "" : config.personalName || "");
  const name = String(config.stampName || "").trim();
  const code = String(config.securityCode || "").trim();
  const textSize = Math.max(13, Math.min(52, Number(config.textSize) || 34));
  const spacing = Math.max(-2, Math.min(8, Number(config.letterSpacing) || 0));
  const symbolSize = Math.max(30, Math.min(116, Number(config.symbolSize) || 84));
  const filter = config.texture && Number(config.textureAmount) > 0
    ? `<filter id="inkTexture" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.68" numOctaves="2" seed="8" result="grain"/><feDisplacementMap in="SourceGraphic" in2="grain" scale="${Math.min(3.2, Number(config.textureAmount) * 0.42)}" xChannelSelector="R" yChannelSelector="G"/></filter>`
    : "";
  const defs = `<defs>${filter}<path id="circleTop" d="M 74 256 A 182 182 0 0 1 438 256"/><path id="ellipseTop" d="M 73 256 A 183 143 0 0 1 439 256"/></defs>`;
  const filterAttr = filter ? ' filter="url(#inkTexture)"' : "";
  let artwork = "";

  if (config.type === "personal") {
    const backgroundShape = `<rect x="75" y="75" width="362" height="362" rx="${config.personalShape === "rounded" ? 24 : 0}" fill="${color}"/>`;
    const chars = [...mainText].slice(0, 8);
    const columns = chars.length > 4 ? 2 : 1;
    const rows = Math.ceil(chars.length / columns);
    const cell = Math.min(106, 285 / Math.max(rows, columns));
    const glyphs = chars.map((character, index) => {
      const column = Math.floor(index / rows);
      const row = index % rows;
      const x = 256 + (column - (columns - 1) / 2) * 112;
      const y = 256 - ((rows - 1) * 50) + row * 100 + cell * 0.34;
      return `<text x="${x}" y="${y}" text-anchor="middle" font-family="${font}" font-size="${cell}" font-weight="600" fill="#fffaf0">${escapeXml(character)}</text>`;
    }).join("");
    artwork = `<g${filterAttr}>${backgroundShape}<rect x="88" y="88" width="336" height="336" rx="${config.personalShape === "rounded" ? 17 : 0}" fill="none" stroke="#fffaf0" stroke-width="${Math.max(2, line * 0.43)}" opacity=".88"/>${glyphs}</g>`;
  } else if (config.type === "square") {
    const secondary = name ? `<text x="256" y="358" text-anchor="middle" font-family="${font}" font-size="${Math.min(25, textSize * 0.66)}" letter-spacing="2" fill="${color}">${escapeXml(name)}</text>` : "";
    const organization = config.organization ? `<text x="256" y="144" text-anchor="middle" font-family="${font}" font-size="${Math.min(23, textSize * .62)}" letter-spacing="2" fill="${color}">${escapeXml(config.organization)}</text>` : "";
    artwork = `<g${filterAttr}><rect x="70" y="70" width="372" height="372" rx="2" fill="none" stroke="${color}" stroke-width="${line}"/><rect x="88" y="88" width="336" height="336" rx="1" fill="none" stroke="${color}" stroke-width="${Math.max(2, line * .45)}"/>${organization}<text x="256" y="286" text-anchor="middle" font-family="${font}" font-size="${Math.min(112, textSize * (mainText.length > 3 ? 1.25 : 1.7))}" font-weight="600" letter-spacing="4" fill="${color}">${escapeXml(mainText)}</text>${secondary}</g>`;
  } else if (config.type === "ellipse") {
    const company = textAlongPath(mainText, "ellipseTop", textSize, color, font, spacing, 500);
    const stampName = name ? `<text x="256" y="340" text-anchor="middle" font-family="${font}" font-size="${Math.min(34, textSize * .88)}" font-weight="600" letter-spacing="2" fill="${color}">${escapeXml(name)}</text>` : "";
    const auxiliary = code ? `<text x="256" y="386" text-anchor="middle" font-family="${font}" font-size="18" letter-spacing="2" fill="${color}">${escapeXml(code)}</text>` : "";
    artwork = `<g${filterAttr}><ellipse cx="256" cy="256" rx="207" ry="164" fill="none" stroke="${color}" stroke-width="${line}"/><ellipse cx="256" cy="256" rx="186" ry="143" fill="none" stroke="${color}" stroke-width="${Math.max(2,line*.52)}"/><path d="M 73 256 A 183 143 0 0 1 439 256" id="ellipse-arc-text-path" fill="none" stroke="none"/>${company}${symbolMarkup(config.centerSymbol, color, symbolSize, config.centerText, font)}${stampName}${auxiliary}</g>`;
  } else {
    const company = textAlongPath(mainText, "circleTop", textSize, color, font, spacing, 560);
    const stampName = name ? `<text x="256" y="355" text-anchor="middle" font-family="${font}" font-size="${Math.min(34, textSize * .88)}" font-weight="600" letter-spacing="2" fill="${color}">${escapeXml(name)}</text>` : "";
    const auxiliary = code ? `<text x="256" y="405" text-anchor="middle" font-family="${font}" font-size="17" letter-spacing="2" fill="${color}">${escapeXml(code)}</text>` : "";
    artwork = `<g${filterAttr}><circle cx="256" cy="256" r="215" fill="none" stroke="${color}" stroke-width="${line}"/><circle cx="256" cy="256" r="190" fill="none" stroke="${color}" stroke-width="${Math.max(2,line*.54)}"/><path d="M 74 256 A 182 182 0 0 1 438 256" id="circle-arc-text-path" fill="none" stroke="none"/>${company}${symbolMarkup(config.centerSymbol, color, symbolSize, config.centerText, font)}${stampName}${auxiliary}</g>`;
  }

  const label = `${TYPE_LABELS[config.type] || "印章"} ${mainText || "未填写文字"}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512" role="img" aria-label="${escapeXml(label)}">${defs}${artwork}</svg>`;
  return { svg, valid: validation.valid, errors: validation.errors, size, label };
}

export const DEFAULT_CONFIG = Object.freeze({
  type: "circle", organization: "山海创意工作室", personalName: "林文", stampName: "创意设计", securityCode: "",
  centerSymbol: "star", centerText: "印", color: "#bd342e", fontFamily: "serif", textSize: 34,
  letterSpacing: 1, size: 512, borderWidth: 7, texture: true, textureAmount: 2, symbolSize: 84,
});
