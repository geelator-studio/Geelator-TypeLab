/**
 * Exportable copy of the Adobe Illustrator ExtendScript (.jsx) companion script
 * so users can download `Export_Glyphs_From_Sheet.jsx` directly from SVG-to-Font Studio Tab 2!
 */
import { downloadBlob } from './fontCompiler';

export const ILLUSTRATOR_JSX_FILENAME = 'Export_Glyphs_From_Sheet.jsx';

export const ILLUSTRATOR_JSX_SOURCE = `/*
 * Export_Glyphs_From_Sheet.jsx — Adobe Illustrator ExtendScript (CC 2019-2026)
 * Companion Script for SVG-to-Font Studio v4.2
 * Cara Pakai: File -> Scripts -> Other Script... pada dokumen .ai hasil Image Trace -> Expand.
 */
#target illustrator

(function () {
  if (app.documents.length === 0) {
    alert('Buka dokumen Adobe Illustrator (.ai) terlebih dahulu.');
    return;
  }

  var doc = app.activeDocument;
  var PUNCT_FILE_NAMES = {
    '!': 'exclam', '"': 'quotedbl', '#': 'numbersign', '$': 'dollar', '%': 'percent',
    '&': 'ampersand', "'": 'quotesingle', '(': 'parenleft', ')': 'parenright', '*': 'asterisk',
    '+': 'plus', ',': 'comma', '-': 'hyphen', '\\u2014': 'emdash', '\\u2013': 'endash',
    '.': 'period', '/': 'slash', ':': 'colon', ';': 'semicolon', '<': 'less',
    '=': 'equal', '>': 'greater', '?': 'question', '@': 'at', '[': 'bracketleft',
    '\\\\': 'backslash', ']': 'bracketright', '^': 'asciicircum', '_': 'underscore',
    '{': 'braceleft', '|': 'bar', '}': 'braceright', '~': 'asciitilde',
    '\`': 'grave', '\\u00B4': 'acute', '\\u2030': 'perthousand', '\\u00B1': 'plusminus',
    '\\u00D7': 'multiply', '\\u00F7': 'divide', '\\u2260': 'notequal', '\\u2264': 'lessequal',
    '\\u2265': 'greaterequal', '\\u00AE': 'registered', '\\u00A9': 'copyright', '\\u2122': 'trademark',
    '\\u00A2': 'cent', '\\u20AC': 'Euro', '\\u00A3': 'sterling', '\\u00A5': 'yen',
    '\\u00B0': 'degree', '\\u00A1': 'exclamdown', '\\u00BF': 'questiondown'
  };

  function tokenToFilename(token) {
    if (token.length >= 2) return 'lig_' + token.replace(/[^A-Za-z0-9_]/g, '_') + '.svg';
    var code = token.charCodeAt(0);
    if (code >= 65 && code <= 90) return 'upper_' + token + '.svg';
    if (code >= 97 && code <= 122) return 'lower_' + token + '.svg';
    if (code >= 48 && code <= 57) return 'num_' + token + '.svg';
    if (PUNCT_FILE_NAMES[token]) return PUNCT_FILE_NAMES[token] + '.svg';
    var hex = code.toString(16).toUpperCase();
    while (hex.length < 4) hex = '0' + hex;
    return 'u' + hex + '.svg';
  }

  function isWhiteColor(col) {
    if (!col) return false;
    try {
      if (col.typename === 'RGBColor') return col.red > 242 && col.green > 242 && col.blue > 242;
      if (col.typename === 'CMYKColor') return col.cyan < 3 && col.magenta < 3 && col.yellow < 3 && col.black < 3;
      if (col.typename === 'GrayColor') return col.gray < 5;
    } catch (e) {}
    return false;
  }

  function isWhiteBackgroundItem(item, abRect) {
    try {
      var gb = item.geometricBounds;
      var w = Math.abs(gb[2] - gb[0]), h = Math.abs(gb[1] - gb[3]);
      var abW = Math.abs(abRect[2] - abRect[0]), abH = Math.abs(abRect[1] - abRect[3]);
      if (w >= abW * 0.92 && h >= abH * 0.92) return true;
      if (item.typename === 'PathItem') {
        if (!item.filled && !item.stroked) return true;
        if (item.filled && isWhiteColor(item.fillColor)) return true;
      }
    } catch (e) {}
    return false;
  }

  function collectSourceItems() {
    var abIdx = doc.artboards.getActiveArtboardIndex();
    var abRect = doc.artboards[abIdx].artboardRect;
    var raw = [], i;
    if (doc.selection && doc.selection.length > 0) {
      for (i = 0; i < doc.selection.length; i++) raw.push(doc.selection[i]);
    } else {
      for (i = 0; i < doc.pageItems.length; i++) {
        var pi = doc.pageItems[i];
        if (pi.parent === doc.activeLayer || (pi.parent && pi.parent.typename === 'Layer')) {
          if (!pi.hidden && !pi.locked) raw.push(pi);
        }
      }
    }
    if (raw.length === 1 && raw[0].typename === 'GroupItem' && raw[0].pageItems.length > 1) {
      var grp = raw[0];
      raw = [];
      for (i = 0; i < grp.pageItems.length; i++) raw.push(grp.pageItems[i]);
    }
    var out = [];
    for (i = 0; i < raw.length; i++) {
      var it = raw[i];
      if (it.hidden || it.locked) continue;
      if (it.typename !== 'PathItem' && it.typename !== 'CompoundPathItem' && it.typename !== 'GroupItem') continue;
      if (isWhiteBackgroundItem(it, abRect)) continue;
      var gb = it.geometricBounds;
      if (!gb) continue;
      var w = gb[2] - gb[0], h = gb[1] - gb[3];
      if (w < 0.5 || h < 0.5) continue;
      out.push({ item: it, l: gb[0], t: gb[1], r: gb[2], b: gb[3], w: w, h: h });
    }
    return out;
  }

  var atomic = collectSourceItems();
  if (atomic.length === 0) {
    alert('Tidak ada objek vektor yang ditemukan.\\nPastikan Anda sudah klik Object -> Expand setelah Image Trace.');
    return;
  }

  var clusters = [], i, j, hs = [];
  for (i = 0; i < atomic.length; i++) {
    clusters.push({ items: [atomic[i].item], l: atomic[i].l, t: atomic[i].t, r: atomic[i].r, b: atomic[i].b });
    hs.push(atomic[i].h);
  }
  hs.sort(function (a, b) { return a - b; });
  var medH = hs[Math.floor(hs.length * 0.5)] || 50;

  var merged = true;
  while (merged) {
    merged = false;
    for (i = 0; i < clusters.length; i++) {
      for (j = i + 1; j < clusters.length; j++) {
        var a = clusters[i], b = clusters[j];
        var overlapX = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        var overlapY = Math.min(a.t, b.t) - Math.max(a.b, b.b);
        var minW = Math.min(a.r - a.l, b.r - b.l);
        if ((overlapX > -1.0 && overlapY > -1.0) || (overlapX > minW * 0.25 && Math.max(a.b - b.t, b.b - a.t) < medH * 0.45 && Math.max(a.t, b.t) - Math.min(a.b, b.b) < medH * 1.45)) {
          a.items = a.items.concat(b.items);
          a.l = Math.min(a.l, b.l); a.t = Math.max(a.t, b.t); a.r = Math.max(a.r, b.r); a.b = Math.min(a.b, b.b);
          clusters.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }

  clusters.sort(function (a, b) { return ((b.t + b.b) * 0.5) - ((a.t + a.b) * 0.5); });
  var rows = [];
  for (i = 0; i < clusters.length; i++) {
    var cl = clusters[i], cy = (cl.t + cl.b) * 0.5, placed = false;
    for (j = 0; j < rows.length; j++) {
      if (Math.abs(cy - rows[j].avgY) < medH * 0.55) {
        rows[j].items.push(cl); rows[j].sumY += cy; rows[j].avgY = rows[j].sumY / rows[j].items.length; placed = true; break;
      }
    }
    if (!placed) rows.push({ items: [cl], sumY: cy, avgY: cy });
  }
  rows.sort(function (a, b) { return b.avgY - a.avgY; });

  var ordered = [];
  for (i = 0; i < rows.length; i++) {
    rows[i].items.sort(function (a, b) { return a.l - b.l; });
    for (j = 0; j < rows[i].items.length; j++) ordered.push(rows[i].items[j]);
  }

  var PRESETS = [
    { name: 'Huruf Besar (A-Z) -> upper_A.svg', seq: 'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z' },
    { name: 'Huruf Kecil (a-z) -> lower_a.svg', seq: 'a b c d e f g h i j k l m n o p q r s t u v w x y z' },
    { name: '0-9 + 32 Simbol Dasar (42)', seq: '0 1 2 3 4 5 6 7 8 9 ! @ # $ % ^ & * ( ) ? / + - = : ; , . \\' " < > [ ] { } \\\\ | _ ~ \\u2014' },
    { name: 'Simbol Pro & Mata Uang (19)', seq: '\\u20AC \\u00A3 \\u00A5 \\u00A2 \\u00A9 \\u00AE \\u2122 \\u2030 \\u00B0 \\u00B1 \\u00D7 \\u00F7 \\u2260 \\u2264 \\u2265 \` \\u00B4 \\u00A1 \\u00BF' },
    { name: 'Ligatures Default (8)', seq: 'fi fl ff ffi AE OE OO ST' }
  ];

  var win = new Window('dialog', 'SVG-to-Font Studio — Auto Export Glyph SVGs');
  win.orientation = 'column'; win.alignChildren = ['fill', 'top']; win.spacing = 10; win.margins = 16;
  win.add('statictext', undefined, 'Terdeteksi: ' + ordered.length + ' glyph dalam ' + rows.length + ' baris.');
  var rowPreset = win.add('group');
  rowPreset.add('statictext', undefined, 'Preset Urutan:');
  var presetDrop = rowPreset.add('dropdownlist', undefined, []);
  for (i = 0; i < PRESETS.length; i++) presetDrop.add('item', PRESETS[i].name);
  presetDrop.selection = ordered.length === 42 ? 2 : ordered.length === 19 ? 3 : ordered.length === 8 ? 4 : 0;
  var seqInput = win.add('edittext', [0, 0, 480, 56], PRESETS[presetDrop.selection.index].seq, { multiline: true });
  presetDrop.onChange = function () { if (presetDrop.selection) seqInput.text = PRESETS[presetDrop.selection.index].seq; };
  var btnRow = win.add('group'); btnRow.alignment = 'right';
  btnRow.add('button', undefined, 'Batal', { name: 'cancel' });
  btnRow.add('button', undefined, 'Pilih Folder & Ekspor SVG', { name: 'ok' });
  if (win.show() !== 1) return;

  var rawSeq = seqInput.text.replace(/^\\s+|\\s+$/g, '');
  var tokens = rawSeq.indexOf(' ') >= 0 ? rawSeq.split(/\\s+/) : rawSeq.split('');
  var outFolder = Folder.selectDialog('Pilih folder tujuan penyimpanan SVG glyph:');
  if (!outFolder) return;

  var count = Math.min(ordered.length, tokens.length);
  var svgOpts = new ExportOptionsSVG();
  svgOpts.embedRasterImages = false; svgOpts.fontSubsetting = SVGFontSubsetting.None;
  svgOpts.documentEncoding = SVGDocumentEncoding.UTF8; svgOpts.coordinatePrecision = 2; svgOpts.preserveEditability = false;

  var pad = 4, exported = 0;
  for (i = 0; i < count; i++) {
    var clItem = ordered[i], tok = tokens[i];
    if (!tok) continue;
    var gw = Math.max(4, (clItem.r - clItem.l) + pad * 2);
    var gh = Math.max(4, (clItem.t - clItem.b) + pad * 2);
    var tmpDoc = app.documents.add(DocumentColorSpace.RGB, gw, gh);
    tmpDoc.artboards[0].artboardRect = [0, gh, gw, 0];
    for (j = 0; j < clItem.items.length; j++) {
      var dup = clItem.items[j].duplicate(tmpDoc.activeLayer, ElementPlacement.PLACEATEND);
      dup.translate(-clItem.l + pad, -clItem.b + pad);
    }
    tmpDoc.exportFile(new File(outFolder.fsName + '/' + tokenToFilename(tok)), ExportType.SVG, svgOpts);
    tmpDoc.close(SaveOptions.DONOTSAVECHANGES);
    exported++;
  }
  alert('Selesai! ' + exported + ' file SVG diekspor ke:\\n' + outFolder.fsName);
})();
`;

export function downloadIllustratorJsxScript(): void {
  downloadBlob(new Blob([ILLUSTRATOR_JSX_SOURCE], { type: 'text/javascript;charset=utf-8' }), ILLUSTRATOR_JSX_FILENAME);
}
