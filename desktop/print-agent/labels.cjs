// Label stock sizes and the checks every page must pass before it can be printed.
const MM = Object.freeze({
  A4: [210, 297],
  A5: [148, 210],
  sticker: [76.2, 50.038],
});
const fail = (status, message) => Object.assign(new Error(message), { status });
const isFormat = (format) => typeof format === "string" && Object.hasOwn(MM, format);

function decodePng(page) {
  if (
    typeof page !== "string" ||
    page.length > 22_369_624 ||
    page.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(page)
  )
    throw fail(400, "Invalid PNG encoding.");
  return Buffer.from(page, "base64");
}

function isPngOfSize(bytes, width, height) {
  return (
    bytes.length >= 33 &&
    bytes.length <= 16 * 1024 * 1024 &&
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    bytes.toString("ascii", 12, 16) === "IHDR" &&
    Math.abs(bytes.readUInt32BE(16) - width) <= 3 &&
    Math.abs(bytes.readUInt32BE(20) - height) <= 3
  );
}

function validatePages(format, pages) {
  if (!isFormat(format) || !Array.isArray(pages) || !pages.length || pages.length > 60)
    throw fail(400, "Invalid label format or page count.");
  const [width, height] = MM[format].map((v) => Math.round((v * 300) / 25.4));
  for (const page of pages)
    if (!isPngOfSize(decodePng(page), width, height)) throw fail(400, "Invalid PNG or label dimensions.");
}

module.exports = { MM, fail, isFormat, validatePages };
