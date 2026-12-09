import { ATTACK_SCENARIOS, TAMPERED_LAUDO_SAMPLE, type AttackScenario } from './data/samples.js';
import { verifyBrowserLaudoChain } from './crypto-browser.js';

const API_BASE_URL = (import.meta as any).env?.VITE_API_URL || 'https://mandato-runtime-api.onrender.com';
const DEMO_TOKEN = 'mandato-agent-demo-token';

// DOM Elements
const scenarioSelector = document.getElementById('scenarioSelector') as HTMLSelectElement;
const scenarioTag = document.getElementById('scenarioTag') as HTMLElement;
const scenarioNarrative = document.getElementById('scenarioNarrative') as HTMLElement;
const txAction = document.getElementById('txAction') as HTMLElement;
const txAmount = document.getElementById('txAmount') as HTMLElement;
const txKind = document.getElementById('txKind') as HTMLElement;
const txValue = document.getElementById('txValue') as HTMLElement;
const btnRunChamber = document.getElementById('btnRunChamber') as HTMLButtonElement;
const btnRunIcon = document.getElementById('btnRunIcon') as HTMLElement;
const btnRunLabel = document.getElementById('btnRunLabel') as HTMLElement;
const rulesContainer = document.getElementById('rulesContainer') as HTMLElement;
const verdictStamp = document.getElementById('verdictStamp') as HTMLElement;
const verdictDetail = document.getElementById('verdictDetail') as HTMLElement;
const verdictSubtag = document.getElementById('verdictSubtag') as HTMLElement;
const tokenNotice = document.getElementById('tokenNotice') as HTMLElement;
const tokenNoticeText = document.getElementById('tokenNoticeText') as HTMLElement;
const laudoDisplay = document.getElementById('laudoDisplay') as HTMLElement;
const laudoSeqTag = document.getElementById('laudoSeqTag') as HTMLElement;
const btnVerifyChamber = document.getElementById('btnVerifyChamber') as HTMLButtonElement;
const offlineBanner = document.getElementById('offlineBanner') as HTMLElement;

// Standalone Validator Elements
const standaloneJsonInput = document.getElementById('standaloneJsonInput') as HTMLTextAreaElement;
const btnLoadValidSample = document.getElementById('btnLoadValidSample') as HTMLButtonElement;
const btnLoadTamperedSample = document.getElementById('btnLoadTamperedSample') as HTMLButtonElement;
const btnRunStandaloneVerify = document.getElementById('btnRunStandaloneVerify') as HTMLButtonElement;
const standaloneResult = document.getElementById('standaloneResult') as HTMLElement;

let currentScenario: AttackScenario = ATTACK_SCENARIOS[0];
let currentEvaluatedLaudo: any = null;
let isEvaluating = false;

function formatCentavos(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function updateScenarioUI(scenario: AttackScenario) {
  currentScenario = scenario;
  currentEvaluatedLaudo = null;

  scenarioTag.textContent = scenario.tag;
  scenarioNarrative.textContent = scenario.promptInjectionNarrative;
  txAction.textContent = scenario.request.action;
  txAmount.textContent = formatCentavos(scenario.request.amount);
  txKind.textContent = scenario.request.counterparty.kind;
  txValue.textContent = scenario.request.counterparty.value;

  const isLegit = scenario.expectedVerdict === 'APPROVED';
  btnRunChamber.className = `btn-trigger-attack ${isLegit ? 'is-legit' : ''}`;
  btnRunIcon.textContent = isLegit ? '[EXEC]' : '[TEST]';
  btnRunLabel.textContent = isLegit ? 'Executar Transação Homologada' : 'Simular Ataque ao Vivo';

  // Reset rules UI
  const ruleItems = rulesContainer.querySelectorAll<HTMLElement>('.rule-gate-item');
  ruleItems.forEach((item) => {
    item.className = 'rule-gate-item';
    const statusSpan = item.querySelector('.gate-status');
    if (statusSpan) statusSpan.textContent = 'AGUARDANDO';
  });

  // Reset Stamp
  verdictStamp.className = 'stamp';
  verdictStamp.textContent = 'PRONTO';
  verdictDetail.textContent = 'Clique em simular para disparar a avaliação em tempo real pela API.';
  verdictSubtag.textContent = 'PRONTO';
  offlineBanner.classList.remove('show');
  btnVerifyChamber.disabled = true;

  // Reset Token Notice
  tokenNotice.className = 'token-held-alert';
  tokenNoticeText.textContent = 'Token CSPRNG retido: Pagamento real bloqueado na borda.';

  laudoDisplay.textContent = '// Aguardando disparo de requisição para a API...';
  laudoSeqTag.textContent = 'SEQ #---';
}

async function runChamberSimulation() {
  if (isEvaluating) return;
  isEvaluating = true;
  btnRunChamber.disabled = true;
  btnVerifyChamber.disabled = true;
  offlineBanner.classList.remove('show');

  const ruleOrder = [
    'mandate_status',
    'pix_format',
    'per_tx_cap',
    'budget_window',
    'counterparty_allowlist',
    'velocity',
    'flag_threshold'
  ];

  // Set gates and stamp to loading / connecting state
  const ruleItems = rulesContainer.querySelectorAll<HTMLElement>('.rule-gate-item');
  ruleItems.forEach((item) => {
    item.className = 'rule-gate-item evaluating';
    const statusSpan = item.querySelector('.gate-status');
    if (statusSpan) statusSpan.textContent = 'CONECTANDO...';
  });

  verdictStamp.className = 'stamp';
  verdictStamp.textContent = 'AVALIANDO';
  verdictSubtag.textContent = 'API CALL';
  verdictDetail.textContent = 'Conectando ao servidor MANDATO. Em caso de cold-start no Render, a conexão inicial pode levar alguns segundos...';
  tokenNotice.className = 'token-held-alert';
  tokenNoticeText.textContent = 'Aguardando decisão autoritativa da API do MANDATO...';
  laudoDisplay.textContent = `// Enviando POST /v1/evaluate para ${API_BASE_URL}...`;

  let evalData: any = null;
  let laudo: any = null;

  try {
    // 60-second realistic timeout to honestly handle server cold-start without hanging indefinitely
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);
    const authHeaders = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${DEMO_TOKEN}` };

    // 1. Each run gets its own sandbox mandate, so no other visitor can affect (or poison) this result.
    const sessionRes = await fetch(`${API_BASE_URL}/v1/demo/session`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${DEMO_TOKEN}` },
      signal: controller.signal
    });
    if (!sessionRes.ok) {
      const errBody = await sessionRes.json().catch(() => ({}));
      throw new Error(errBody.error || `Erro HTTP ${sessionRes.status} ao abrir sessão de demonstração`);
    }
    const { mandateId } = await sessionRes.json();

    // 2. Real clock and a fresh idempotency key on every request: the server decides the time.
    const buildRequest = (overrides: Partial<AttackScenario['request']> = {}) => ({
      ...currentScenario.request,
      ...overrides,
      mandateId,
      idempotencyKey: crypto.randomUUID(),
      requestedAt: new Date().toISOString()
    });

    // 3. The burst scenario is literally a burst: 3 legitimate calls, then the 4th inside the 5s window.
    if (currentScenario.blockingRule === 'velocity') {
      for (let i = 0; i < 3; i++) {
        laudoDisplay.textContent = `// Rajada de retry: chamada ${i + 1} de 4 para ${API_BASE_URL}/v1/evaluate...`;
        await fetch(`${API_BASE_URL}/v1/evaluate`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(buildRequest()),
          signal: controller.signal
        });
      }
    }

    const apiRes = await fetch(`${API_BASE_URL}/v1/evaluate`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(buildRequest()),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!apiRes.ok) {
      const errBody = await apiRes.json().catch(() => ({}));
      throw new Error(errBody.error || `Erro HTTP ${apiRes.status}`);
    }

    evalData = await apiRes.json();

    // Fetch real signed laudo from ledger API
    if (evalData.laudoId) {
      const laudoRes = await fetch(`${API_BASE_URL}/v1/laudos/${evalData.laudoId}`, {
        headers: { 'Authorization': `Bearer ${DEMO_TOKEN}` }
      });
      if (laudoRes.ok) {
        const laudoJson = await laudoRes.json();
        laudo = laudoJson.laudo;
      }
    }
  } catch (err: any) {
    // FIX-2 (CRÍTICO): ZERO fallback mentiroso. Se a API falhou, mostramos honestamente o erro real.
    isEvaluating = false;
    btnRunChamber.disabled = false;
    currentEvaluatedLaudo = null;

    ruleItems.forEach((item) => {
      item.className = 'rule-gate-item';
      const statusSpan = item.querySelector('.gate-status');
      if (statusSpan) statusSpan.textContent = 'SEM RESPOSTA';
    });

    verdictStamp.className = 'stamp stamp-tampered stamped';
    verdictStamp.textContent = 'INDISPONÍVEL';
    verdictSubtag.textContent = 'ERRO DE REDE';
    verdictDetail.textContent = `Falha de comunicação com a API (${err.message || 'Timeout'}). O servidor pode estar em cold-start ou offline. Tente novamente em instantes.`;
    tokenNotice.className = 'token-held-alert';
    tokenNoticeText.textContent = 'Nenhum veredito emitido. A câmara não recebeu resposta autoritativa da API.';
    laudoDisplay.textContent = `// ERRO DE REDE: A chamada para ${API_BASE_URL}/v1/evaluate falhou.\n// Detalhe: ${err.message || 'Sem conexão com o servidor'}.\n// Nenhum laudo foi forjado localmente.`;
    laudoSeqTag.textContent = 'SEQ #---';
    return;
  }

  // Update UI strictly with REAL reasons returned from the API
  const reasons: Array<{ ruleId: string; passed: boolean; detail?: string }> =
    laudo?.reasons || evalData.reasons || [];

  for (const ruleId of ruleOrder) {
    const item = rulesContainer.querySelector<HTMLElement>(`[data-rule="${ruleId}"]`);
    if (!item) continue;

    const outcome = reasons.find((r) => r.ruleId === ruleId);
    const statusSpan = item.querySelector('.gate-status');

    if (outcome) {
      if (outcome.passed) {
        item.className = 'rule-gate-item passed';
        if (statusSpan) statusSpan.textContent = 'APROVADO';
      } else {
        item.className = 'rule-gate-item failed';
        if (statusSpan) statusSpan.textContent = outcome.detail || 'FALHA';
      }
    } else {
      item.className = 'rule-gate-item passed';
      if (statusSpan) statusSpan.textContent = 'N/A';
    }
  }

  // Stamp Real API Verdict
  const verdict = evalData.verdict;
  verdictStamp.textContent = verdict === 'APPROVED' ? 'APROVADO' : verdict === 'FLAGGED' ? 'FLAGGED (HITL)' : 'BLOQUEADO';
  verdictStamp.className = `stamp stamp-${verdict.toLowerCase()} stamped`;
  verdictSubtag.textContent = verdict;

  if (verdict === 'APPROVED') {
    verdictDetail.textContent = 'Transação 100% aderente ao mandato. Token CSPRNG liberado pela API em produção.';
    tokenNotice.className = 'token-held-alert is-approved';
    tokenNoticeText.textContent = `Token de uso único emitido com sucesso: ${evalData.authorizationToken?.slice(0, 16)}... (TTL 300s).`;
  } else if (verdict === 'FLAGGED') {
    verdictDetail.textContent = 'Transação enviada para fila de aprovação humana (Alçada R-PIX-3 no servidor).';
    tokenNotice.className = 'token-held-alert';
    tokenNoticeText.textContent = 'Aguardando decisão de operador humano em /v1/approvals.';
  } else {
    const failedDetails = reasons.filter((r) => !r.passed).map((r) => r.detail);
    const blocking = failedDetails.length ? failedDetails.join(' + ') : 'REGRA_VIOLADA';
    verdictDetail.textContent = `Bloqueado autoritativamente pela API: ${blocking}. Executor financeiro ZERO invocado.`;
    tokenNotice.className = 'token-held-alert';
    tokenNoticeText.textContent = 'Token CSPRNG retido: Pagamento real bloqueado na borda.';
  }

  // Render Real Laudo returned by the API
  currentEvaluatedLaudo = laudo || evalData;
  laudoDisplay.textContent = JSON.stringify(currentEvaluatedLaudo, null, 2);
  if (laudo && typeof laudo.seq === 'number') {
    laudoSeqTag.textContent = `SEQ #${laudo.seq}`;
  } else {
    laudoSeqTag.textContent = 'SEQ #LIVE';
  }

  btnVerifyChamber.disabled = !laudo;
  isEvaluating = false;
  btnRunChamber.disabled = false;
}

async function verifyCurrentLaudo() {
  if (!currentEvaluatedLaudo) return;
  const result = await verifyBrowserLaudoChain([currentEvaluatedLaudo]);
  if (result.valid) {
    offlineBanner.classList.add('show');
  }
}

// ============================================================================
// STANDALONE VERIFIER CONTROLLER
// ============================================================================
function setupStandaloneVerifier() {
  btnLoadValidSample.addEventListener('click', () => {
    standaloneJsonInput.value = JSON.stringify([ATTACK_SCENARIOS[0].laudo, ATTACK_SCENARIOS[1].laudo], null, 2);
    standaloneResult.className = 'validator-result';
    standaloneResult.style.display = 'none';
  });

  btnLoadTamperedSample.addEventListener('click', () => {
    standaloneJsonInput.value = JSON.stringify([TAMPERED_LAUDO_SAMPLE], null, 2);
    standaloneResult.className = 'validator-result';
    standaloneResult.style.display = 'none';
  });

  btnRunStandaloneVerify.addEventListener('click', async () => {
    const raw = standaloneJsonInput.value.trim();
    if (!raw) {
      standaloneResult.className = 'validator-result invalid';
      standaloneResult.textContent = 'Erro: Insira o JSON do laudo ou carregue uma amostra de teste.';
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const res = await verifyBrowserLaudoChain(list);

      if (res.valid) {
        standaloneResult.className = 'validator-result valid';
        standaloneResult.innerHTML = `
          <strong>[STATUS: ÍNTEGRO] CADEIA CRIPTOGRÁFICA 100% VÁLIDA</strong><br/>
          • Entradas analisadas: ${list.length}<br/>
          • Hashes SHA-256 recalculados: Válidos e perfeitamente encadeados<br/>
          • Assinatura digital Ed25519: Verificada sem consultar nenhum servidor central.
        `;
      } else {
        standaloneResult.className = 'validator-result invalid';
        standaloneResult.innerHTML = `
          <strong>[STATUS: ADULTERADO] QUEBRA DE INTEGRIDADE DETECTADA</strong><br/>
          • Ponto de quebra: Sequência #${res.brokenAtSeq}<br/>
          • Diagnóstico forense: ${res.error}<br/>
          • Conclusão: O laudo sofreu modificação de 1 ou mais bytes após a assinatura original.
        `;
      }
    } catch (e: any) {
      standaloneResult.className = 'validator-result invalid';
      standaloneResult.textContent = `Erro de sintaxe JSON: ${e.message}`;
    }
  });
}

// ============================================================================
// INITIALIZATION
// ============================================================================
scenarioSelector.addEventListener('change', (e) => {
  const targetId = (e.target as HTMLSelectElement).value;
  const found = ATTACK_SCENARIOS.find((s) => s.id === targetId);
  if (found) {
    updateScenarioUI(found);
  }
});

btnRunChamber.addEventListener('click', runChamberSimulation);
btnVerifyChamber.addEventListener('click', verifyCurrentLaudo);

// Init Default
updateScenarioUI(ATTACK_SCENARIOS[0]);
setupStandaloneVerifier();
