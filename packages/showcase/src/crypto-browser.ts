import { canonicalJsonStringify } from '@mandato/core';
import { AUTHORITY_PUBLIC_KEY_PEM } from './data/samples.js';

export interface ChainVerificationResult {
  valid: boolean;
  brokenAtSeq: number | null;
  error: string | null;
  details: Array<{
    seq: number;
    laudoId: string;
    computedHash: string;
    expectedHash: string;
    prevHashMatch: boolean;
    hashMatch: boolean;
    signatureMatch: boolean;
    status: 'VALID' | 'TAMPERED';
  }>;
}

export function pemToSpkiBytes(pem: string): Uint8Array {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function hexToUint8Array(hex: string): Uint8Array {
  const cleanHex = hex.trim();
  if (cleanHex.length % 2 !== 0) {
    return new Uint8Array();
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16);
  }
  return bytes;
}

export async function computeSha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `sha256:${hex}`;
}

export async function importEd25519PublicKey(publicKeyPem: string): Promise<CryptoKey | null> {
  try {
    const spkiBytes = pemToSpkiBytes(publicKeyPem);
    return await crypto.subtle.importKey(
      'spki',
      spkiBytes.buffer as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
  } catch {
    return null;
  }
}

/**
 * Verificação Criptográfica Completa no Browser (Integridade SHA-256 + Autenticidade Ed25519)
 * Valida a cadeia de blocos, a integridade RFC 8785 do corpo e a assinatura digital da autoridade.
 */
export async function verifyBrowserLaudoChain(
  laudos: any[],
  publicKeyPem: string = AUTHORITY_PUBLIC_KEY_PEM
): Promise<ChainVerificationResult> {
  if (!Array.isArray(laudos) || laudos.length === 0) {
    return {
      valid: false,
      brokenAtSeq: null,
      error: 'Cadeia de laudos vazia ou em formato inválido',
      details: []
    };
  }

  const cryptoKey = await importEd25519PublicKey(publicKeyPem);
  const details: ChainVerificationResult['details'] = [];

  for (let i = 0; i < laudos.length; i++) {
    const entry = laudos[i];
    const seq = entry.seq ?? i;
    const prevEntry = i > 0 ? laudos[i - 1] : null;

    // 1. Validar encadeamento prevHash
    const expectedPrevHash = prevEntry ? prevEntry.hash : 'sha256:0';
    const prevHashMatch = entry.prevHash === expectedPrevHash;

    // 2. Recomputar hash canônico RFC 8785 do corpo
    const { signature: sigRaw, hash: _h, ...body } = entry;
    const canonicalStr = canonicalJsonStringify(body);
    const computedHash = await computeSha256Hex(canonicalStr);
    const hashMatch = computedHash === entry.hash;

    // 3. Validar assinatura digital Ed25519 da autoridade
    let signatureMatch = false;
    if (cryptoKey && sigRaw) {
      try {
        const sigHex = String(sigRaw).replace(/^ed25519:/, '').trim();
        const sigBytes = hexToUint8Array(sigHex);
        const dataBytes = new TextEncoder().encode(entry.hash);

        signatureMatch = await crypto.subtle.verify(
          { name: 'Ed25519' },
          cryptoKey,
          sigBytes.buffer as ArrayBuffer,
          dataBytes.buffer as ArrayBuffer
        );
      } catch {
        signatureMatch = false;
      }
    }

    const isEntryValid = prevHashMatch && hashMatch && signatureMatch;

    details.push({
      seq,
      laudoId: entry.laudoId ?? `entry-${seq}`,
      computedHash,
      expectedHash: entry.hash,
      prevHashMatch,
      hashMatch,
      signatureMatch,
      status: isEntryValid ? 'VALID' : 'TAMPERED'
    });

    if (!prevHashMatch) {
      return {
        valid: false,
        brokenAtSeq: seq,
        error: `Quebra de encadeamento prevHash na sequência #${seq}. Esperado: '${expectedPrevHash}', Recebido: '${entry.prevHash}'`,
        details
      };
    }

    if (!hashMatch) {
      return {
        valid: false,
        brokenAtSeq: seq,
        error: `Adulteração de corpo detectada na sequência #${seq}. Hash recalculado '${computedHash}' diverge do hash assinado no ledger '${entry.hash}'`,
        details
      };
    }

    if (!signatureMatch) {
      return {
        valid: false,
        brokenAtSeq: seq,
        error: `Assinatura digital Ed25519 inválida na sequência #${seq} — autenticidade não comprovada (assinatura forjada ou chave de autoridade não reconhecida)`,
        details
      };
    }
  }

  return {
    valid: true,
    brokenAtSeq: null,
    error: null,
    details
  };
}
