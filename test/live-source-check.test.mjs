import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLiveArgs, sniffAudio } from '../scripts/live-source-check.mjs';

test('live smoke 参数：多源、默认值与严格校验', () => {
  const options = parseLiveArgs([
    '--source', 'https://example.com/a.js',
    '--source=b.js',
    '--keyword', '  稻香  ',
    '--providers', 'KW, tx, ',
    '--tracks', '3',
    '--quality=320k',
    '--timeout', '15000',
    '--json',
  ]);
  assert.deepEqual(options.sources, ['https://example.com/a.js', 'b.js']);
  assert.equal(options.keyword, '稻香');
  assert.deepEqual(options.providers, ['kw', 'tx']);
  assert.equal(options.tracks, 3);
  assert.equal(options.quality, '320k');
  assert.equal(options.timeoutMs, 15000);
  assert.equal(options.json, true);
  assert.equal(parseLiveArgs(['--help']).help, true);
  assert.equal(parseLiveArgs(['--source', 'a.js']).tracks, 2);

  assert.throws(() => parseLiveArgs([]), /至少需要一个 --source/);
  assert.throws(() => parseLiveArgs(['--source']), /缺少取值/);
  assert.throws(() => parseLiveArgs(['--source=']), /缺少取值/);
  assert.throws(() => parseLiveArgs(['--source', 'a.js', '--tracks', '0']), /1-5 的整数/);
  assert.throws(() => parseLiveArgs(['--source', 'a.js', '--quality', 'hires']), /仅支持/);
  assert.throws(() => parseLiveArgs(['--source', 'a.js', '--keyword', '  ']), /不能为空/);
  assert.throws(() => parseLiveArgs(['--source', 'a.js', '--wat']), /未知选项/);
});

test('live smoke 音频头：识别 MP3/FLAC/M4A/OGG/WAV/AAC 并拒绝网页', () => {
  const bytes = (...values) => Uint8Array.from(values);
  const ascii = (text) => Uint8Array.from(Buffer.from(text, 'latin1'));
  assert.equal(sniffAudio(ascii('ID3\x04\x00\x00\x00\x00\x00\x00\xff\xfb')), 'mp3');
  assert.equal(sniffAudio(bytes(0xff, 0xfb, 0x90, 0x64)), 'mp3');
  assert.equal(sniffAudio(ascii('fLaC\x00\x00\x00\x22')), 'flac');
  assert.equal(sniffAudio(ascii('OggS\x00\x02')), 'ogg');
  assert.equal(sniffAudio(ascii('RIFF\x24\x00\x00\x00WAVEfmt ')), 'wav');
  assert.equal(sniffAudio(bytes(0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20)), 'm4a');
  assert.equal(sniffAudio(bytes(0xff, 0xf1, 0x50, 0x80)), 'aac');
  assert.equal(sniffAudio(ascii('<!doctype html><html>')), '');
  assert.equal(sniffAudio(ascii('{"error":"expired"}')), '');
  assert.equal(sniffAudio(new Uint8Array()), '');
});
