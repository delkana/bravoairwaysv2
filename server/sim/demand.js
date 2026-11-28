// Passenger choice and seat allocation for one month.
// Input: a flat list of operating legs for all airlines. Output: per-leg traffic and revenue, per-market summaries.
// Every market also contains the non-player "Rest of Industry" (ROI) and a "don't fly" option.
import { W, marketDemand, refFare, REF_LEIS, REF_BIZ, seasonMult } from './world.js';
import { P } from './params.js';
import { clamp, monthOf } from './util.js';
import { accOverrides } from './eras.js';

export const WEEKS = 52 / 12;

/** daily connections between two spokes flown f1/f2 times a day through a station */
export function connFreqDaily(f1, f2, st) {
  const lo = Math.min(f1, f2), hi = Math.max(f1, f2);
  if (st.banks >= 3) return hi >= st.banks ? lo : Math.min(lo, (f1 * f2) / st.banks);
  return lo * st.q; // rolling hub / focus city
}

/**
 * legs: [{ al, a, b, freq, seats, capLF, prot, fareL, fareB, block, turboprop, age, premium }]
 *   al = airline index; a/b = airport idx; freq = weekly round trips; fareL/fareB = multipliers vs reference (incl. fare structure)
 * airlines: [{ rep, service, ontime, connAdj, ffpPull, attract, depShare: Map(metroIdx->share), lounge: Map(apIdx->bonus),
 *              stations: Map(apIdx->{q, banks, lay}), partners: Set(alIdx), allianceHubs: Set(apIdx)|null, leisFareBias }]
 * env: { t, hUS, hCA, evMult(mi,mj)->[b,l], roi: Map(marketKey -> r), fuelAdj }
 */
export function simulateDemand(legs, airlines, env) {
  const { t } = env;
  const n = W.n, M = W.M, nAl = airlines.length, nLegs = legs.length;
  const fb = P.fareBeta, qb = P.freqBeta;
  // how easily the metro's travellers reach each airport, as it was that month (Mirabel's monopoly of Montreal's overseas flights)
  const accOv = accOverrides(t);
  const airports = accOv.size ? W.airports.map((a) => (accOv.has(a.idx) ? { ...a, accL: accOv.get(a.idx)[0], accB: accOv.get(a.idx)[1] } : a)) : W.airports;

  // ---- per-leg precompute ----
  const legCap = new Float64Array(nLegs), legDist = new Float64Array(nLegs);
  const byAirport = airlines.map(() => new Map()); // al -> apIdx -> [leg idx]
  for (let i = 0; i < nLegs; i++) {
    const L = legs[i];
    legDist[i] = W.dist[L.a * n + L.b];
    legCap[i] = L.freq * WEEKS * 2 * L.seats * L.capLF;
    const m = byAirport[L.al];
    (m.get(L.a) || m.set(L.a, []).get(L.a)).push(i);
    (m.get(L.b) || m.set(L.b, []).get(L.b)).push(i);
  }

  // ---- itineraries (structure of arrays) ----
  const itMk = [], itAl = [], itL1 = [], itL2 = [], itAb = [], itAl_ = [], itFb = [], itFl = [], itMb = [], itMl = [], itShare1 = [], itNext = [];
  const mkIndex = new Map(); const mkMi = [], mkMj = [], mkHead = [], mkDist = [], mkCad = [];
  const addIt = (mi, mj, al, l1, l2, Ab, Al, mB, mL, rf, share1, d, cad) => {
    if (mi > mj) { const x = mi; mi = mj; mj = x; }
    const key = mi * M + mj;
    let k = mkIndex.get(key);
    if (k === undefined) { k = mkMi.length; mkIndex.set(key, k); mkMi.push(mi); mkMj.push(mj); mkHead.push(-1); mkDist.push(d); mkCad.push(cad); }
    itMk.push(k); itAl.push(al); itL1.push(l1); itL2.push(l2); itAb.push(Ab); itAl_.push(Al);
    itMb.push(mB); itMl.push(mL); itFb.push(rf * REF_BIZ * mB); itFl.push(rf * REF_LEIS * mL); itShare1.push(share1);
    itNext.push(mkHead[k]); mkHead[k] = itMk.length - 1;
  };

  const refCache = new Map();
  const ref = (d, cad) => { const k = Math.round(d) * 2 + (cad ? 1 : 0); let v = refCache.get(k); if (v === undefined) { v = refFare(d, t, cad) * env.fuelAdj; refCache.set(k, v); } return v; };
  const isCad = (x, y) => airports[x].ctry === 'CA' && airports[y].ctry === 'CA';

  const alVb = new Float64Array(nAl), alVl = new Float64Array(nAl);
  for (let a = 0; a < nAl; a++) {
    const A = airlines[a];
    alVb[a] = P.repBeta.biz * (A.rep - 50) + P.serviceBeta.biz * (A.service - 3) + P.ontimeBeta.biz * (A.ontime - 0.8) + Math.log(A.attract || 1);
    alVl[a] = P.repBeta.leis * (A.rep - 50) + P.serviceBeta.leis * (A.service - 3) + P.ontimeBeta.leis * (A.ontime - 0.8) + Math.log(A.attract || 1) + (A.leisBonus || 0);
  }
  const endBonus = (A, x) => P.loyaltyBeta * A.ffpPull * (A.depShare.get(airports[x].metroIdx) || 0) + (A.lounge.get(x) || 0);
  const ramp = (L) => (L.age >= P.rampMonths ? 1 : P.rampStart + (1 - P.rampStart) * (L.age / P.rampMonths));

  // nonstops
  for (let i = 0; i < nLegs; i++) {
    const L = legs[i], A = airlines[L.al];
    const pa = airports[L.a], pb = airports[L.b];
    if (pa.metroIdx === pb.metroIdx || L.freq <= 0) continue;
    const d = legDist[i];
    const lf = Math.log(Math.max(L.qf ?? L.freq, 0.5) / 7);
    const loy = endBonus(A, L.a) + endBonus(A, L.b);
    const prop = L.turboprop ? Math.max(0, L.block - 1) * 0.22 : 0;
    const r = ramp(L);
    const Vb = qb.biz * lf + - fb.biz * (L.fareB * (A.bizFareBias || 1) - 1) + (L.comfB || 0) + alVb[L.al] + Math.log(pa.accB * pb.accB) + loy - prop * 1.3 + (L.premium && L.block > 2.5 ? P.premiumCabinBeta * L.premium : 0);
    const Vl = qb.leis * lf + - fb.leis * (L.fareL * (A.leisFareBias || 1) - 1) + (L.comfL || 0) + alVl[L.al] + Math.log(pa.accL * pb.accL) + loy * 0.35 - prop;
    const cad = isCad(L.a, L.b);
    addIt(pa.metroIdx, pb.metroIdx, L.al, i, -1, Math.exp(Vb) * r, Math.exp(Vl) * r, L.fareB, L.fareL, ref(d, cad), 1, d, cad);
  }

  // connections (own metal, and partner metal)
  const connect = (al1, i1, al2, i2, h, cross) => {
    const L1 = legs[i1], L2 = legs[i2];
    const x = L1.a === h ? L1.b : L1.a, y = L2.a === h ? L2.b : L2.a;
    if (x === y) return;
    const px = airports[x], py = airports[y];
    if (px.metroIdx === py.metroIdx) return;
    const d = W.dist[x * n + y];
    if (d < P.minConnDist) return;
    const d1 = legDist[i1], d2 = legDist[i2];
    if (d1 + d2 > (d < 700 ? P.circuityShort : P.circuity) * d + 60) return;
    const A1 = airlines[al1], A2 = airlines[al2];
    // connections come from the real timetable at the station (partner connections are estimated)
    let f, lay;
    if (!cross) {
      const m = A1.conn.get(h); if (!m) return;
      const e1 = m.get(`${x}|${y}`), e2 = m.get(`${y}|${x}`);
      const nn = ((e1?.n || 0) + (e2?.n || 0)) / 2; if (nn <= 0) return;
      f = nn * 7; lay = e1 && e2 ? (e1.lay + e2.lay) / 2 : (e1 || e2).lay;
    } else {
      const q = Math.max(A1.stQ.get(h) || 0, A2.stQ.get(h) || 0); if (q <= 0) return;
      f = Math.min(L1.freq, L2.freq) * 0.45 * q; lay = 1.8;
    }
    if (f < 0.5) return;
    const mL = Math.sqrt(L1.fareL * L2.fareL) * P.connDiscount;
    const mB = Math.sqrt(L1.fareB * L2.fareB) * P.connDiscount;
    const lf = Math.log(Math.max(f, 0.5) / 7);
    const extra = (L1.block + L2.block + lay) - (d / 500 + 0.45);
    const adj = (A1.connAdj + A2.connAdj) / 2 - (cross ? 0.15 : 0);
    const prop = ((L1.turboprop ? Math.max(0, L1.block - 1) : 0) + (L2.turboprop ? Math.max(0, L2.block - 1) : 0)) * 0.22;
    const loy = endBonus(A1, x) + endBonus(A2, y);
    const vb = (alVb[al1] + alVb[al2]) / 2, vl = (alVl[al1] + alVl[al2]) / 2;
    const Vb = qb.biz * lf + - fb.biz * (mB * (A1.bizFareBias || 1) - 1) + ((L1.comfB || 0) + (L2.comfB || 0)) / 2 + vb + Math.log(px.accB * py.accB) + loy - P.connPenalty.biz + adj - P.timeBeta.biz * extra - prop * 1.3;
    const Vl = qb.leis * lf + - fb.leis * (mL * (A1.leisFareBias || 1) - 1) + ((L1.comfL || 0) + (L2.comfL || 0)) / 2 + vl + Math.log(px.accL * py.accL) + loy * 0.35 - P.connPenalty.leis + adj * 0.6 - P.timeBeta.leis * extra - prop;
    const r = Math.min(ramp(L1), ramp(L2));
    const cad = isCad(x, y);
    const s1 = Math.sqrt(d1) / (Math.sqrt(d1) + Math.sqrt(d2));
    addIt(px.metroIdx, py.metroIdx, al1, i1, i2, Math.exp(Vb) * r, Math.exp(Vl) * r, mB, mL, ref(d, cad), s1, d, cad);
  };
  for (let a = 0; a < nAl; a++) {
    const A = airlines[a];
    for (const [h, list] of byAirport[a]) {
      if (A.conn.has(h) && list.length > 1) {
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) connect(a, list[i], a, list[j], h, false);
      }
      if (A.partners && A.partners.size) for (const b of A.partners) {
        if (b <= a) continue;
        const other = byAirport[b].get(h); if (!other) continue;
        for (const i of list) for (const j of other) connect(a, i, b, j, h, true);
      }
    }
  }

  // ---- demand by itinerary ----
  const nIt = itMk.length, nMk = mkMi.length, month = monthOf(t);
  const qB = new Float64Array(nIt), qL = new Float64Array(nIt), accB = new Float64Array(nIt), accL = new Float64Array(nIt);
  const mkRealB = new Float64Array(nMk), mkRealL = new Float64Array(nMk), mkRoiB = new Float64Array(nMk), mkRoiL = new Float64Array(nMk);
  const mkRoiPaxB = new Float64Array(nMk), mkRoiPaxL = new Float64Array(nMk), mkRoiFare = new Float64Array(nMk), mkNf = new Float64Array(nMk);
  const sB = new Float64Array(nAl), sL = new Float64Array(nAl);
  const nest = P.airlineNest;
  for (let k = 0; k < nMk; k++) {
    const mi = mkMi[k], mj = mkMj[k];
    let [dB, dL] = marketDemand(mi, mj, t);
    const ma = W.metros[mi], mb = W.metros[mj];
    const [eB, eL] = env.evMult(mi, mj);
    dB *= eB; dL *= eL;
    mkRealB[k] = dB; mkRealL[k] = dL;
    // Rest of Industry
    let roiB = 0, roiL = 0, roiFare = 1;
    const noRoi = ma.eas || mb.eas;
    const wnf = noRoi ? P.noFlyEAS : P.noFly;
    if (!noRoi) {
      // the industry's timetable is set for the year, not the month: its frequency follows the market's average size, so seasonal peaks and troughs fall on whoever is flying
      const [ssB, ssL] = seasonMult(mi, mj, month);
      const fReal = (dB / ssB + dL / ssL) / (WEEKS * 2 * P.roiPaxPerFlight);
      const F = Math.max(fReal, P.roiMinFreq) / 7;
      const nu = clamp(fReal / 14, 0, 1);
      let minL = 9, minB = 9;
      for (let i = mkHead[k]; i >= 0; i = itNext[i]) if (itL2[i] < 0) { if (itMl[i] < minL) minL = itMl[i]; if (itMb[i] < minB) minB = itMb[i]; }
      roiFare = clamp(minL, P.roiMatchFloor, 1);
      const roiFareB = clamp(minB, 0.9, 1);
      const r = env.roi.get(mi * M + mj) ?? 1;
      roiB = r * Math.pow(F, qb.biz) * Math.exp(-(1 - nu) * P.connPenalty.biz) * Math.exp(-fb.biz * (roiFareB - 1));
      roiL = r * Math.pow(F, qb.leis) * Math.exp(-(1 - nu) * P.connPenalty.leis) * Math.exp(-fb.leis * (roiFare - 1));
    }
    mkRoiB[k] = roiB; mkRoiL[k] = roiL; mkRoiFare[k] = roiFare; mkNf[k] = wnf;
    sB.fill(0); sL.fill(0);
    for (let i = mkHead[k]; i >= 0; i = itNext[i]) { sB[itAl[i]] += itAb[i]; sL[itAl[i]] += itAl_[i]; }
    let totB = wnf + roiB, totL = wnf + roiL;
    for (let a = 0; a < nAl; a++) {
      if (sB[a] > 0) { const e = Math.pow(sB[a], nest); totB += e; sB[a] = e / sB[a]; }
      if (sL[a] > 0) { const e = Math.pow(sL[a], nest); totL += e; sL[a] = e / sL[a]; }
    }
    // market-level price response: share-weighted average fare of everyone flying
    let wB = roiB, wL = roiL, fB_ = roiB * 1, fL_ = roiL * roiFare;
    for (let i = mkHead[k]; i >= 0; i = itNext[i]) {
      const b = itAb[i] * sB[itAl[i]], l = itAl_[i] * sL[itAl[i]];
      wB += b; wL += l; fB_ += b * itMb[i]; fL_ += l * itMl[i];
    }
    const stimB = wB > 0 ? clamp(Math.exp(-P.marketKappa.biz * (fB_ / wB - 1)), 0.25, 1.6) : 1;
    const stimL = wL > 0 ? clamp(Math.exp(-P.marketKappa.leis * (fL_ / wL - 1)), 0.2, 2.0) : 1;
    const potB = dB * P.potential * stimB, potL = dL * P.potential * stimL;
    for (let i = mkHead[k]; i >= 0; i = itNext[i]) {
      qB[i] = potB * itAb[i] * sB[itAl[i]] / totB;
      qL[i] = potL * itAl_[i] * sL[itAl[i]] / totL;
    }
    mkRoiPaxB[k] = potB * roiB / totB; mkRoiPaxL[k] = potL * roiL / totL;
  }

  // ---- alliance beyond-gateway feed ----
  const beyond = new Float64Array(nLegs);
  for (let i = 0; i < nIt; i++) {
    if (itL2[i] >= 0) continue;
    const l = itL1[i], L = legs[l], A = airlines[L.al];
    if (A.allianceHubs && (A.allianceHubs.has(L.a) || A.allianceHubs.has(L.b))) beyond[l] = P.allianceBeyond * (qB[i] + qL[i]);
  }

  // ---- capacity: revenue management protects seats for business; leisure fills the rest ----
  const loadB = new Float64Array(nLegs), loadL = new Float64Array(nLegs);
  const facB = new Float64Array(nLegs), facL = new Float64Array(nLegs);
  const usedB = new Float64Array(nLegs), usedL = new Float64Array(nLegs), usedBeyond = new Float64Array(nLegs);
  const dmdB = new Float64Array(nLegs), dmdL = new Float64Array(nLegs);
  const pass = (srcB, srcL, first) => {
    loadB.fill(0); loadL.fill(0);
    for (let i = 0; i < nIt; i++) {
      const l1 = itL1[i], l2 = itL2[i];
      loadB[l1] += srcB[i]; loadL[l1] += srcL[i];
      if (l2 >= 0) { loadB[l2] += srcB[i]; loadL[l2] += srcL[i]; }
    }
    for (let l = 0; l < nLegs; l++) {
      if (first) { dmdB[l] = loadB[l]; dmdL[l] = loadL[l] + beyond[l]; loadL[l] += beyond[l]; }
      const rem = Math.max(0, legCap[l] - usedB[l] - usedL[l] - usedBeyond[l]);
      const tot = loadB[l] + loadL[l];
      if (tot <= rem) { facB[l] = 1; facL[l] = 1; continue; }
      const p = legs[l].prot; // share of seats sold business-first
      const bPri = Math.min(loadB[l], rem), bPro = loadB[l] * (rem / tot);
      const bAcc = p * bPri + (1 - p) * bPro;
      facB[l] = loadB[l] > 0 ? bAcc / loadB[l] : 1;
      facL[l] = loadL[l] > 0 ? Math.min(1, (rem - bAcc) / loadL[l]) : 1;
    }
    for (let i = 0; i < nIt; i++) {
      const l1 = itL1[i], l2 = itL2[i];
      const fB = l2 >= 0 ? Math.min(facB[l1], facB[l2]) : facB[l1];
      const fL = l2 >= 0 ? Math.min(facL[l1], facL[l2]) : facL[l1];
      const b = srcB[i] * fB, lq = srcL[i] * fL;
      accB[i] += b; accL[i] += lq;
      usedB[l1] += b; usedL[l1] += lq;
      if (l2 >= 0) { usedB[l2] += b; usedL[l2] += lq; }
    }
    if (first) for (let l = 0; l < nLegs; l++) usedBeyond[l] = beyond[l] * facL[l];
  };
  pass(qB, qL, true);
  const hasRoom = (i) => {
    const l1 = itL1[i], l2 = itL2[i];
    return legCap[l1] - usedB[l1] - usedL[l1] - usedBeyond[l1] > 1 && (l2 < 0 || legCap[l2] - usedB[l2] - usedL[l2] - usedBeyond[l2] > 1);
  };
  // recapture: spilled passengers look for another itinerary with seats (or go to ROI / stay home)
  let unmetB = new Float64Array(nMk), unmetL = new Float64Array(nMk);
  for (let i = 0; i < nIt; i++) { unmetB[itMk[i]] += qB[i] - accB[i]; unmetL[itMk[i]] += qL[i] - accL[i]; }
  for (let roundN = 0; roundN < 2; roundN++) {
    const addB = new Float64Array(nIt), addL = new Float64Array(nIt);
    let any = false;
    for (let k = 0; k < nMk; k++) {
      const spB = unmetB[k] * P.recapture, spL = unmetL[k] * P.recapture;
      if (spB + spL < 1) continue;
      let wB = mkNf[k] + mkRoiB[k], wL = mkNf[k] + mkRoiL[k];
      for (let i = mkHead[k]; i >= 0; i = itNext[i]) if (hasRoom(i)) { wB += itAb[i]; wL += itAl_[i]; }
      for (let i = mkHead[k]; i >= 0; i = itNext[i]) if (hasRoom(i)) { addB[i] = spB * itAb[i] / wB; addL[i] = spL * itAl_[i] / wL; any = true; }
      mkRoiPaxB[k] += spB * mkRoiB[k] / wB; mkRoiPaxL[k] += spL * mkRoiL[k] / wL;
    }
    if (!any) break;
    const b0 = accB.slice(), l0 = accL.slice();
    pass(addB, addL, false);
    unmetB = new Float64Array(nMk); unmetL = new Float64Array(nMk);
    for (let i = 0; i < nIt; i++) { unmetB[itMk[i]] += addB[i] - (accB[i] - b0[i]); unmetL[itMk[i]] += addL[i] - (accL[i] - l0[i]); }
  }

  // ---- results ----
  const out = legs.map(() => ({ paxB: 0, paxL: 0, connPax: 0, rev: 0, dmdB: 0, dmdL: 0, beyondPax: 0, localShare: 0, competitors: 0, roiShare: 0 }));
  const markets = new Map(); // key -> { realB, realL, d, pax, roiPax, roiFare, by: [...] }
  for (let k = 0; k < nMk; k++) {
    const by = new Map(); let fareW = 0;
    for (let i = mkHead[k]; i >= 0; i = itNext[i]) {
      const pax = accB[i] + accL[i]; fareW += accB[i] * itMb[i] + accL[i] * itMl[i];
      const rev = accB[i] * itFb[i] + accL[i] * itFl[i];
      const l1 = itL1[i], l2 = itL2[i];
      const o1 = out[l1];
      if (l2 < 0) { o1.paxB += accB[i]; o1.paxL += accL[i]; o1.rev += rev; }
      else {
        const o2 = out[l2], s1 = itShare1[i];
        o1.paxB += accB[i]; o1.paxL += accL[i]; o1.connPax += pax; o1.rev += rev * s1;
        o2.paxB += accB[i]; o2.paxL += accL[i]; o2.connPax += pax; o2.rev += rev * (1 - s1);
      }
      let e = by.get(itAl[i]);
      if (!e) { e = { al: itAl[i], pax: 0, paxB: 0, rev: 0, nonstopPax: 0, fareL: 0, fareB: 0, freq: 0, ns: false }; by.set(itAl[i], e); }
      e.pax += pax; e.paxB += accB[i]; e.rev += rev;
      if (l2 < 0) { e.nonstopPax += pax; e.freq += legs[l1].freq; if (!e.ns || itFl[i] < e.fareL) { e.fareL = itFl[i]; e.fareB = itFb[i]; } e.ns = true; }
      else if (!e.ns && (!e.fareL || itFl[i] < e.fareL)) { e.fareL = itFl[i]; e.fareB = itFb[i]; }
    }
    let tot = 0; for (const e of by.values()) tot += e.pax;
    const rf = ref(mkDist[k], mkCad[k]);
    markets.set(mkMi[k] * M + mkMj[k], {
      realB: mkRealB[k], realL: mkRealL[k], d: mkDist[k], pax: tot, avgFare: tot > 0 ? fareW / tot : 1, roiPax: mkRoiPaxB[k] + mkRoiPaxL[k],
      roiFareL: rf * REF_LEIS * mkRoiFare[k], refL: rf * REF_LEIS, refB: rf * REF_BIZ, by: [...by.values()],
    });
  }
  for (let l = 0; l < nLegs; l++) {
    const o = out[l], L = legs[l];
    o.dmdB = dmdB[l]; o.dmdL = dmdL[l];
    if (usedBeyond[l] > 0) {
      const rf = ref(legDist[l], false) * REF_LEIS * L.fareL * 0.9;
      o.beyondPax = usedBeyond[l]; o.paxL += usedBeyond[l]; o.rev += usedBeyond[l] * rf;
    }
    const pa = airports[L.a], pb = airports[L.b];
    const mi = Math.min(pa.metroIdx, pb.metroIdx), mj = Math.max(pa.metroIdx, pb.metroIdx);
    const mk = markets.get(mi * M + mj);
    if (mk) {
      const all = mk.pax + mk.roiPax;
      const mine = mk.by.find((e) => e.al === L.al);
      o.localShare = mine && all > 0 ? mine.pax / all : 0;
      o.roiShare = all > 0 ? mk.roiPax / all : 0;
      o.competitors = mk.by.filter((e) => e.al !== L.al && e.pax > 1).length;
    }
  }
  return { legs: out, markets, nItineraries: nIt, nMarkets: nMk };
}
