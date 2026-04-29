/**
 * loanCalc.js — 貸款計算工具（支援浮動利率）
 *
 * 浮動利率邏輯：
 *  - rateHistory: [{ effectiveDate: 'yyyy-MM-dd', rate: '2.5' }, ...]
 *  - 每期依貸款起始日 + 期次計算對應日期，取當時生效的最新利率
 *  - 利率變動時，以當時剩餘本金 + 剩餘期數 + 新利率重新計算月付額（模擬真實房貸重設）
 */

/**
 * 取得指定日期生效的利率（從利率歷史中查詢，找不到則用貸款原始利率）
 */
export function getEffectiveRate(loan, rateHistory = [], targetDate) {
  const baseRate = parseFloat(loan.interestRate) || 0;
  if (!rateHistory || rateHistory.length === 0) return baseRate;

  // 取生效日 ≤ targetDate 的最後一筆（最新的）
  const sorted = [...rateHistory]
    .filter(r => r.loanId === loan.id && r.effectiveDate <= targetDate)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

  if (sorted.length === 0) return baseRate;
  return parseFloat(sorted[sorted.length - 1].rate) || baseRate;
}

/**
 * 計算貸款當月應還金額（支援浮動利率）
 * @param {object} loan - 貸款資料
 * @param {number} [paidMonths] - 已還期數
 * @param {Array}  [rateHistory] - 利率異動歷史 [{ loanId, effectiveDate, rate }]
 * @returns {{ principal: number, interest: number, total: number }}
 */
export function calcLoanMonthly(loan, paidMonths = 0, rateHistory = []) {
  const principal = parseFloat(loan.principal) || 0;
  const termMonths = parseInt(loan.termMonths) || 1;

  // 取得當月（第 paidMonths+1 期）生效利率
  const currentDate = loan.startDate
    ? addMonthsToDate(loan.startDate, paidMonths)
    : null;
  const annualRate = currentDate
    ? getEffectiveRate(loan, rateHistory, currentDate)
    : (parseFloat(loan.interestRate) || 0);
  const monthlyRate = annualRate / 100 / 12;

  // 還息不還本：每月只還利息（用當前剩餘本金計算）
  if (loan.repaymentType === '還息不還本') {
    const interest = Math.round(principal * monthlyRate);
    return { principal: 0, interest, total: interest };
  }

  if (rateHistory && rateHistory.filter(r => r.loanId === loan.id).length > 0 && loan.startDate) {
    // 浮動利率：計算到 paidMonths 期的剩餘本金與當前月付額
    const schedule = generateAmortizationSchedule(loan, rateHistory);
    if (paidMonths < schedule.length) {
      const row = schedule[paidMonths];
      return { principal: row.principal, interest: row.interest, total: row.total };
    }
  }

  // 固定利率回退計算
  if (loan.loanMethod === '等額本息') {
    if (monthlyRate === 0) {
      const p = Math.round(principal / termMonths);
      return { principal: p, interest: 0, total: p };
    }
    const payment = Math.round(
      principal * monthlyRate * Math.pow(1 + monthlyRate, termMonths)
      / (Math.pow(1 + monthlyRate, termMonths) - 1)
    );
    const remainingPrincipal = calcRemainingPrincipal(principal, monthlyRate, termMonths, paidMonths);
    const interest = Math.round(remainingPrincipal * monthlyRate);
    const paidPrincipal = payment - interest;
    return { principal: paidPrincipal, interest, total: payment };
  }

  // 等額本金
  if (loan.loanMethod === '等額本金') {
    const monthlyPrincipal = Math.round(principal / termMonths);
    const remainingPrincipal = principal - monthlyPrincipal * paidMonths;
    const interest = Math.round(remainingPrincipal * monthlyRate);
    return { principal: monthlyPrincipal, interest, total: monthlyPrincipal + interest };
  }

  return { principal: 0, interest: 0, total: 0 };
}

/**
 * 計算等額本息在第 n 期後的剩餘本金（單一利率版）
 */
function calcRemainingPrincipal(principal, monthlyRate, termMonths, paidMonths) {
  if (monthlyRate === 0) return principal - (principal / termMonths) * paidMonths;
  return principal
    * (Math.pow(1 + monthlyRate, termMonths) - Math.pow(1 + monthlyRate, paidMonths))
    / (Math.pow(1 + monthlyRate, termMonths) - 1);
}

/**
 * 日期加 n 個月，回傳 'yyyy-MM-dd' 字串
 */
function addMonthsToDate(dateStr, months) {
  const d = new Date(dateStr);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

/**
 * 產生完整還款計劃表（支援浮動利率）
 *
 * 浮動利率模型：
 *  每期先查詢當期生效利率；若利率相比上期有變化，
 *  以「當期剩餘本金 + 剩餘期數 + 新利率」重新計算月付額（模擬銀行重設）。
 *
 * @param {object} loan
 * @param {Array}  rateHistory - [{ loanId, effectiveDate, rate }]
 * @returns {Array<{ month: number, date: string, principal: number, interest: number, total: number, remaining: number, rate: number }>}
 */
export function generateAmortizationSchedule(loan, rateHistory = []) {
  const principal = parseFloat(loan.principal) || 0;
  const baseAnnualRate = parseFloat(loan.interestRate) || 0;
  const termMonths = parseInt(loan.termMonths) || 1;
  const schedule = [];

  const loanRateHistory = (rateHistory || []).filter(r => r.loanId === loan.id);

  if (loan.repaymentType === '還息不還本') {
    for (let i = 1; i <= termMonths; i++) {
      const date = loan.startDate ? addMonthsToDate(loan.startDate, i - 1) : null;
      const annualRate = date ? getEffectiveRate(loan, loanRateHistory.map(r => ({ ...r, loanId: loan.id })), date) : baseAnnualRate;
      const monthlyRate = annualRate / 100 / 12;
      const interest = Math.round(principal * monthlyRate);
      schedule.push({ month: i, date, principal: 0, interest, total: interest, remaining: principal, rate: annualRate });
    }
    return schedule;
  }

  let remaining = principal;
  let currentPayment = 0; // 當前月付額（等額本息時動態計算）
  let prevRate = null;

  for (let i = 0; i < termMonths; i++) {
    if (remaining <= 0) break;

    const date = loan.startDate ? addMonthsToDate(loan.startDate, i) : null;
    const annualRate = date
      ? getEffectiveRate(loan, loanRateHistory, date)
      : baseAnnualRate;
    const monthlyRate = annualRate / 100 / 12;
    const remainingTerm = termMonths - i;

    if (loan.loanMethod === '等額本息') {
      // 當利率變動或首期，重新計算月付額
      if (prevRate === null || Math.abs(annualRate - prevRate) > 0.0001) {
        if (monthlyRate === 0) {
          currentPayment = Math.round(remaining / remainingTerm);
        } else {
          currentPayment = Math.round(
            remaining * monthlyRate * Math.pow(1 + monthlyRate, remainingTerm)
            / (Math.pow(1 + monthlyRate, remainingTerm) - 1)
          );
        }
        prevRate = annualRate;
      }
      const interest = Math.round(remaining * monthlyRate);
      const principalPaid = Math.min(currentPayment - interest, remaining);
      remaining = Math.max(0, remaining - principalPaid);
      schedule.push({ month: i + 1, date, principal: principalPaid, interest, total: currentPayment, remaining, rate: annualRate });
    } else {
      // 等額本金：每月本金固定 = 原始本金 / 總期數
      const monthlyPrincipal = Math.round(principal / termMonths);
      const interest = Math.round(remaining * monthlyRate);
      remaining = Math.max(0, remaining - monthlyPrincipal);
      prevRate = annualRate;
      schedule.push({ month: i + 1, date, principal: monthlyPrincipal, interest, total: monthlyPrincipal + interest, remaining, rate: annualRate });
    }
  }

  return schedule;
}

/**
 * 計算已還期數（從貸款起始日到現在）
 */
export function calcPaidMonths(startDate) {
  if (!startDate) return 0;
  const start = new Date(startDate);
  const now = new Date();
  return Math.max(0, (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()));
}
