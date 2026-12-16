/**
 * 依存ゼロの標準 ZIP (Store / 非圧縮) 生成ユーティリティ。
 * WebP はすでに高圧縮バイナリのため Store 方式 (compression method = 0) を採用し、
 * CRC-32 と UTF-8 パスフラグ付きで主要 OS / 解凍ツールと互換性のある ZIP を生成します。
 */
(function (root) {
  'use strict';

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toDosDateTime(date) {
    const d = date instanceof Date ? date : new Date();
    const year = Math.max(1980, d.getFullYear());
    const dosTime = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
    const dosDate = (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  /**
   * @param {Array<{ path: string, data: Uint8Array, date?: Date }>} files
   * @returns {Uint8Array}
   */
  function buildZipBytes(files) {
    if (!Array.isArray(files) || files.length === 0) {
      throw new Error('ZIP に含めるファイルがありません。');
    }
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const file of files) {
      const normalizedPath = String(file.path || '').replace(/^\/+/, '').replace(/\\/g, '/');
      if (!normalizedPath) {
        throw new Error('ZIP 内のファイルパスが空です。');
      }
      const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
      const nameBytes = encoder.encode(normalizedPath);
      const checksum = crc32(data);
      const { dosTime, dosDate } = toDosDateTime(file.date);
      const size = data.length;

      // Local File Header (30 bytes + name + data)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 0x04034b50, true); // Local file header signature
      localView.setUint16(4, 20, true);         // Version needed to extract (2.0)
      localView.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      localView.setUint16(8, 0, true);          // Compression method: 0 (Store)
      localView.setUint16(10, dosTime, true);
      localView.setUint16(12, dosDate, true);
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, size, true);
      localView.setUint32(22, size, true);
      localView.setUint16(26, nameBytes.length, true);
      localView.setUint16(28, 0, true);         // Extra field length
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, data);

      // Central Directory Header (46 bytes + name)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(centralHeader.buffer);
      centralView.setUint32(0, 0x02014b50, true); // Central directory signature
      centralView.setUint16(4, 20, true);         // Version made by
      centralView.setUint16(6, 20, true);         // Version needed to extract
      centralView.setUint16(8, 0x0800, true);     // UTF-8 filename flag
      centralView.setUint16(10, 0, true);         // Compression method: 0 (Store)
      centralView.setUint16(12, dosTime, true);
      centralView.setUint16(14, dosDate, true);
      centralView.setUint32(16, checksum, true);
      centralView.setUint32(20, size, true);
      centralView.setUint32(24, size, true);
      centralView.setUint16(28, nameBytes.length, true);
      centralView.setUint16(30, 0, true);         // Extra field length
      centralView.setUint16(32, 0, true);         // File comment length
      centralView.setUint16(34, 0, true);         // Disk number start
      centralView.setUint16(36, 0, true);         // Internal file attributes
      centralView.setUint32(38, 0, true);         // External file attributes
      centralView.setUint32(42, offset, true);    // Relative offset of local header
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + data.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const part of centralParts) {
      centralSize += part.length;
    }

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const eocdView = new DataView(eocd.buffer);
    eocdView.setUint32(0, 0x06054b50, true); // EOCD signature
    eocdView.setUint16(4, 0, true);          // Number of this disk
    eocdView.setUint16(6, 0, true);          // Disk where central directory starts
    eocdView.setUint16(8, files.length, true);
    eocdView.setUint16(10, files.length, true);
    eocdView.setUint32(12, centralSize, true);
    eocdView.setUint32(16, centralOffset, true);
    eocdView.setUint16(20, 0, true);         // Comment length

    const totalSize = centralOffset + centralSize + eocd.length;
    const output = new Uint8Array(totalSize);
    let cursor = 0;
    for (const part of localParts) {
      output.set(part, cursor);
      cursor += part.length;
    }
    for (const part of centralParts) {
      output.set(part, cursor);
      cursor += part.length;
    }
    output.set(eocd, cursor);
    return output;
  }

  function createZipBlob(files) {
    const bytes = buildZipBytes(files);
    return new Blob([bytes], { type: 'application/zip' });
  }

  const api = { crc32, buildZipBytes, createZipBlob };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.PlayerPhotoZip = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
