import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, escapeXml, renderStampSvg, validateStampConfig } from "../stamp.js";

test("renders a transparent vector preview with the requested export size", () => {
  const result = renderStampSvg({ ...DEFAULT_CONFIG, size: 640 });
  assert.equal(result.valid, true);
  assert.match(result.svg, /width="640" height="640" viewBox="0 0 512 512"/);
  assert.match(result.svg, /<circle cx="256" cy="256" r="215"/);
  assert.match(result.svg, /<textPath href="#circleTop"/);
  assert.doesNotMatch(result.svg, /<rect[^>]+fill="(?:white|#ffffff)"/);
});

test("renders all four stamp structures", () => {
  const expected = {
    circle: /<circle cx="256" cy="256" r="215"/,
    ellipse: /<ellipse cx="256" cy="256" rx="207" ry="164"/,
    square: /<rect x="70" y="70" width="372" height="372"/,
    personal: /<rect x="75" y="75" width="362" height="362" rx="0" fill="#bd342e"/,
  };
  for (const [type, structure] of Object.entries(expected)) {
    const result = renderStampSvg({ ...DEFAULT_CONFIG, type });
    assert.equal(result.valid, true, `${type} should have a valid default main text`);
    assert.match(result.svg, structure, `${type} markup should include its frame`);
  }
});

test("escapes user-provided XML markup", () => {
  assert.equal(escapeXml(`<A & "B">`), "&lt;A &amp; &quot;B&quot;&gt;");
  const { svg } = renderStampSvg({ ...DEFAULT_CONFIG, organization: "甲<svg>乙" });
  assert.match(svg, /甲&lt;svg&gt;乙/);
  assert.doesNotMatch(svg, /<textPath[^>]*>甲<svg>/);
});

test("validates required text, control characters and color", () => {
  assert.equal(validateStampConfig({ ...DEFAULT_CONFIG, organization: "" }).valid, false);
  assert.equal(validateStampConfig({ ...DEFAULT_CONFIG, organization: "甲\n乙" }).valid, false);
  assert.equal(validateStampConfig({ ...DEFAULT_CONFIG, color: "red" }).errors.color, "请选择有效的颜色。");
  assert.equal(validateStampConfig({ ...DEFAULT_CONFIG, organization: "海风设计社" }).valid, true);
});
