#!/usr/bin/env node
/**
 * JPBL_Assets 選手名鑑写真マニフェスト自動生成・検証スクリプト
 *
 * players/primary/ および players/secondary/ 配下の WebP 画像を走査し、
 * 形式・寸法 (500x500)・ファイル名を検証した上で players/manifest.json を生成します。
 *
 * 使い方:
 *   node scripts/generate-player-photo-manifest.mjs [--root <dir>] [--check] [--validate-only]
 *
 * オプション:
 *   --root <dir>     リポジトリルート（省略時はスクリプトの親ディレクトリ）
 *   --check          既存の players/manifest.json と生成結果に差分があれば終了コード 1
 *   --validate-only  画像の検証のみ行い、manifest.json を書き換えない
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SCHEMA_VERSION = 1;
const EXPECTED_WIDTH = 500;
const EXPECTED_HEIGHT = 500;
const VALID_FILENAME_RE = /^([A-Za-z0-9_-]+)\.webp$/;

/**
 * WebP バイナリヘッダを解析して幅・高さを取得する。
 * VP8 (非可逆) / VP8L (可逆) / VP8X (拡張) の各チャンクに対応。
 * @param {Buffer} buffer
 * @returns {{ width: number, height: number, format: string } | { error: string }}
 */
export function parseWebpDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 30) {
    return { error: 'ファイルサイズが小さすぎるため有効なWebPではありません。' };
  }
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    return { error: 'RIFF/WEBPシグネチャが一致しません（WebP形式ではありません）。' };
  }

  const chunkType = buffer.toString('ascii', 12, 16);

  if (chunkType === 'VP8X') {
    if (buffer.length < 30) {
      return { error: 'VP8Xヘッダが途中で切れています。' };
    }
    const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
    const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    return { width, height, format: 'VP8X' };
  }

  if (chunkType === 'VP8 ') {
    if (buffer.length < 30) {
      return { error: 'VP8ヘッダが途中で切れています。' };
    }
    // キーフレームのスタートコード (0x9d 0x01 0x2a) を確認
    if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) {
      return { error: 'VP8キーフレームのシグネチャが不正です。' };
    }
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return { width, height, format: 'VP8' };
  }

  if (chunkType === 'VP8L') {
    if (buffer.length < 25) {
      return { error: 'VP8Lヘッダが途中で切れています。' };
    }
    if (buffer[20] !== 0x2f) {
      return { error: 'VP8Lシグネチャバイト(0x2f)が不正です。' };
    }
    const bits = buffer.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height, format: 'VP8L' };
  }

  return { error: `未対応または不正なWebPチャンク種別です: "${chunkType}"` };
}

/**
 * コンテンツのSHA-256先頭12文字をキャッシュバスター用ハッシュとして返す。
 * @param {Buffer} buffer
 * @returns {string}
 */
function computeShortHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);
}

/**
 * 文字列キーの決定的コードポイント順比較。
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareCodePoints(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * 指定ルート配下の players/primary, players/secondary を検証・集計する。
 * @param {string} rootDir
 */
export function buildPlayerPhotoManifest(rootDir) {
  const playersRoot = path.join(rootDir, 'players');
  const slots = [
    { key: 'primary', hashKey: 'primaryHash', dir: path.join(playersRoot, 'primary'), relDir: 'players/primary' },
    { key: 'secondary', hashKey: 'secondaryHash', dir: path.join(playersRoot, 'secondary'), relDir: 'players/secondary' }
  ];

  const errors = [];
  /** @type {Map<string, { primary?: boolean, primaryHash?: string, secondary?: boolean, secondaryHash?: string }>} */
  const records = new Map();

  for (const slot of slots) {
    if (!fs.existsSync(slot.dir)) {
      continue;
    }
    const entries = fs.readdirSync(slot.dir, { withFileTypes: true });
    entries.sort((left, right) => compareCodePoints(left.name, right.name));

    for (const entry of entries) {
      // .gitkeep などの隠しファイルは管理用として無視する
      if (entry.name.startsWith('.')) {
        continue;
      }
      const relPath = `${slot.relDir}/${entry.name}`;
      const fullPath = path.join(slot.dir, entry.name);

      if (!entry.isFile()) {
        errors.push(`${relPath}: 通常ファイル以外のエントリは配置できません。`);
        continue;
      }

      const match = VALID_FILENAME_RE.exec(entry.name);
      if (!match) {
        errors.push(`${relPath}: ファイル名が不正です。"{選手個人番号}.webp"（半角英数字・ハイフン・アンダースコア、小文字 .webp）にしてください。`);
        continue;
      }

      const playerId = match[1];
      let buffer;
      try {
        buffer = fs.readFileSync(fullPath);
      } catch (readError) {
        errors.push(`${relPath}: ファイル読み込みに失敗しました (${readError.message})`);
        continue;
      }

      const parsed = parseWebpDimensions(buffer);
      if ('error' in parsed) {
        errors.push(`${relPath}: ${parsed.error}`);
        continue;
      }

      if (parsed.width !== EXPECTED_WIDTH || parsed.height !== EXPECTED_HEIGHT) {
        errors.push(`${relPath}: 画像寸法が ${parsed.width}x${parsed.height}px です。${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}px にしてください。`);
        continue;
      }

      const current = records.get(playerId) || {};
      current[slot.key] = true;
      current[slot.hashKey] = computeShortHash(buffer);
      records.set(playerId, current);
    }
  }

  // 決定的順序で players オブジェクトを構築
  const sortedIds = Array.from(records.keys()).sort(compareCodePoints);
  const players = {};
  for (const playerId of sortedIds) {
    const raw = records.get(playerId);
    const ordered = {};
    if (raw.primary) {
      ordered.primary = true;
      ordered.primaryHash = raw.primaryHash;
    }
    if (raw.secondary) {
      ordered.secondary = true;
      ordered.secondaryHash = raw.secondaryHash;
    }
    players[playerId] = ordered;
  }

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    players
  };

  // JSオブジェクトの整数キー優先列挙に左右されず、JSONファイル上で常にコードポイント昇順にする
  const playerLines = sortedIds.map(playerId => {
    const entryJson = JSON.stringify(players[playerId], null, 2)
      .split('\n')
      .map((line, index) => (index === 0 ? line : `    ${line}`))
      .join('\n');
    return `    ${JSON.stringify(playerId)}: ${entryJson}`;
  });
  const playersBlock = playerLines.length ? `{\n${playerLines.join(',\n')}\n  }` : '{}';
  const json = `{\n  "schemaVersion": ${SCHEMA_VERSION},\n  "players": ${playersBlock}\n}\n`;

  return {
    ok: errors.length === 0,
    errors,
    manifest,
    json,
    playerCount: sortedIds.length
  };
}

function parseCliArgs(argv) {
  const options = {
    root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    check: false,
    validateOnly: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root' && argv[i + 1]) {
      options.root = path.resolve(argv[++i]);
    } else if (arg === '--check') {
      options.check = true;
    } else if (arg === '--validate-only') {
      options.validateOnly = true;
    } else {
      throw new Error(`不明なオプションです: ${arg}`);
    }
  }
  return options;
}

function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const result = buildPlayerPhotoManifest(options.root);

  if (!result.ok) {
    console.error('[ERROR] 選手写真ファイルの検証に失敗しました:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  if (options.validateOnly) {
    console.log(`[OK] 選手写真の検証が完了しました（対象選手数: ${result.playerCount}）。`);
    return;
  }

  const manifestPath = path.join(options.root, 'players', 'manifest.json');
  const existing = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : null;

  if (options.check) {
    if (existing !== result.json) {
      console.error('[ERROR] players/manifest.json が最新の画像ファイル構成と一致していません。');
      process.exit(1);
    }
    console.log(`[OK] players/manifest.json は最新です（対象選手数: ${result.playerCount}）。`);
    return;
  }

  if (existing === result.json) {
    console.log(`[OK] players/manifest.json に変更はありません（対象選手数: ${result.playerCount}）。`);
    return;
  }

  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, result.json, 'utf8');
  console.log(`[OK] players/manifest.json を更新しました（対象選手数: ${result.playerCount}）。`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
