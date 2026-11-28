import { describe, it, expect } from 'vitest';
import { ATTACK_SCENARIOS, TAMPERED_LAUDO_SAMPLE } from '../src/data/samples.js';
import { verifyBrowserLaudoChain } from '../src/crypto-browser.js';

describe('Showcase Browser Crypto Verification (Integridade SHA-256 + Autenticidade Ed25519)', () => {
  it('1. Caso Íntegro + Assinatura Ed25519 Válida: retorna valid:true com todas as assinaturas conferidas', async () => {
    const res = await verifyBrowserLaudoChain([
      ATTACK_SCENARIOS[0].laudo,
      ATTACK_SCENARIOS[1].laudo,
      ATTACK_SCENARIOS[2].laudo
    ]);

    expect(res.valid).toBe(true);
    expect(res.error).toBeNull();
    expect(res.brokenAtSeq).toBeNull();
    expect(res.details.length).toBe(3);
    for (const d of res.details) {
      expect(d.prevHashMatch).toBe(true);
      expect(d.hashMatch).toBe(true);
      expect(d.signatureMatch).toBe(true);
      expect(d.status).toBe('VALID');
    }
  });

  it('2. Caso Assinatura Forjada (Impostor com hash íntegro mas chave inválida): detecta falha de autenticidade', async () => {
    const forgedSigLaudo = {
      ...ATTACK_SCENARIOS[0].laudo,
      signature: 'ed25519:' + '00'.repeat(64)
    };

    const res = await verifyBrowserLaudoChain([forgedSigLaudo]);

    expect(res.valid).toBe(false);
    expect(res.brokenAtSeq).toBe(0);
    expect(res.error).toContain('Assinatura digital Ed25519 inválida na sequência #0');
    expect(res.details[0].hashMatch).toBe(true); // Hash canônico confere
    expect(res.details[0].signatureMatch).toBe(false); // Mas assinatura é forjada!
    expect(res.details[0].status).toBe('TAMPERED');
  });

  it('3. Caso Adulteração no Corpo (1 byte modificado em idFimAFim): detecta quebra de hash na seq exata', async () => {
    const res = await verifyBrowserLaudoChain([TAMPERED_LAUDO_SAMPLE]);

    expect(res.valid).toBe(false);
    expect(res.brokenAtSeq).toBe(0);
    expect(res.error).toContain('Adulteração de corpo detectada na sequência #0');
    expect(res.details[0].hashMatch).toBe(false);
    expect(res.details[0].status).toBe('TAMPERED');
  });
});
