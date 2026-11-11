import { BillingReportRow } from './billing-dashboard.graphql';
import {
  BillIssueKey,
  billIssues,
  billStage,
  billStages,
  billingTotals,
  currenciesUsed,
  isOpen,
  outstandingAging,
  rollUpBills,
  roundMoney,
} from './billing-summary';

/** A fixed "now", so ages and expiries do not move with the clock. */
const NOW = new Date('2026-06-15T12:00:00Z').getTime();

const daysFromNow = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

/** One row of the report, with only the fields a test cares about set. */
const row = (over: Partial<BillingReportRow>): BillingReportRow => ({
  billDetailUid: 'b1',
  billId: 'BILL-1',
  billName: 'A bill',
  status: 'WAITING_FOR_PAYMENT',
  currencyCode: 'TZS',
  billItemUid: 'i1',
  finalBillItemAmount: 100,
  finalBillItemEqvAmount: 100,
  billAmount: 100,
  generatedAt: daysFromNow(-10),
  expiredAt: daysFromNow(20),
  ...over,
});

const issue = (rows: BillingReportRow[], key: BillIssueKey) =>
  billIssues(rollUpBills(rows, NOW)).find((i) => i.key === key)!;

describe('rollUpBills', () => {
  it('counts a bill once however many lines it has', () => {
    // Three lines of one 300 bill, each row repeating the same bill total.
    const rows = [
      row({ billItemUid: 'i1', finalBillItemAmount: 100, finalBillItemEqvAmount: 100, billAmount: 300 }),
      row({ billItemUid: 'i2', finalBillItemAmount: 100, finalBillItemEqvAmount: 100, billAmount: 300 }),
      row({ billItemUid: 'i3', finalBillItemAmount: 100, finalBillItemEqvAmount: 100, billAmount: 300 }),
    ];

    const bills = rollUpBills(rows, NOW);

    expect(bills).toHaveLength(1);
    expect(bills[0].items).toBe(3);
    expect(bills[0].billAmount).toBe(300);
    expect(bills[0].billAmountTzs).toBe(300);
  });

  it('counts a payment once however many lines repeat it', () => {
    const paid = { trxId: 'TRX-1', paidAmount: 300, trxDate: daysFromNow(-1) };
    const rows = [
      row({ billItemUid: 'i1', billAmount: 300, ...paid }),
      row({ billItemUid: 'i2', billAmount: 300, ...paid }),
    ];

    const [bill] = rollUpBills(rows, NOW);

    expect(bill.paid).toBe(300);
    expect(bill.outstanding).toBe(0);
  });

  it('adds two different payments on one bill', () => {
    const rows = [
      row({
        billItemUid: 'i1',
        billAmount: 300,
        trxId: 'TRX-1',
        paidAmount: 100,
        trxDate: daysFromNow(-5),
      }),
      row({
        billItemUid: 'i1',
        billAmount: 300,
        trxId: 'TRX-2',
        paidAmount: 50,
        trxDate: daysFromNow(-2),
      }),
    ];

    const [bill] = rollUpBills(rows, NOW);

    expect(bill.paid).toBe(150);
    expect(bill.outstanding).toBe(150);
    expect(bill.lastPaidAt).toBe(daysFromNow(-2));
  });

  it('converts a payment to TZS at the bill’s own rate when the report gives no TZS figure', () => {
    // 100 USD billed, recorded as 250,000 TZS: a rate of 2,500.
    const rows = [
      row({
        currencyCode: 'USD',
        billAmount: 100,
        finalBillItemAmount: 100,
        finalBillItemEqvAmount: 250_000,
        trxId: 'TRX-1',
        paidAmount: 40,
        trxDate: daysFromNow(-1),
      }),
    ];

    const [bill] = rollUpBills(rows, NOW);

    expect(bill.paidTzs).toBe(100_000);
    expect(bill.outstandingTzs).toBe(150_000);
  });

  it('takes the report’s own TZS figures when it gives them', () => {
    const rows = [
      row({
        currencyCode: 'USD',
        billAmount: 100,
        billEqvAmount: 260_000,
        finalBillItemEqvAmount: 250_000,
        trxId: 'TRX-1',
        paidAmount: 40,
        paidAmountTzs: 105_000,
      }),
    ];

    const [bill] = rollUpBills(rows, NOW);

    expect(bill.billAmountTzs).toBe(260_000);
    expect(bill.paidTzs).toBe(105_000);
    expect(bill.outstandingTzs).toBe(155_000);
  });

  it('falls back to the lines when the bill has no stored total', () => {
    const rows = [
      row({ billItemUid: 'i1', billAmount: undefined, finalBillItemAmount: 70, finalBillItemEqvAmount: 70 }),
      row({ billItemUid: 'i2', billAmount: undefined, finalBillItemAmount: 30, finalBillItemEqvAmount: 30 }),
    ];

    expect(rollUpBills(rows, NOW)[0].billAmount).toBe(100);
  });

  it('keeps separate bills apart', () => {
    const rows = [row({ billDetailUid: 'b1' }), row({ billDetailUid: 'b2' })];
    expect(rollUpBills(rows, NOW)).toHaveLength(2);
  });

  it('works out age and days to expiry', () => {
    const [bill] = rollUpBills(
      [row({ generatedAt: daysFromNow(-10), expiredAt: daysFromNow(4) })],
      NOW,
    );

    expect(bill.ageDays).toBe(10);
    expect(bill.expiresInDays).toBe(4);
  });

  it('dates a bill that was never generated from when it was created', () => {
    const [bill] = rollUpBills(
      [row({ generatedAt: undefined, billCreatedAt: daysFromNow(-6) })],
      NOW,
    );

    expect(bill.ageDays).toBe(6);
  });

  it('skips a row with no bill to belong to', () => {
    const orphan = row({ billDetailUid: undefined, billId: undefined });
    expect(rollUpBills([orphan], NOW)).toEqual([]);
  });
});

describe('billStage', () => {
  it('puts each status at its stage', () => {
    expect(billStage('CREATED')).toBe('raised');
    expect(billStage('DRAFT')).toBe('raised');
    expect(billStage('APPROVED')).toBe('raised');
    expect(billStage('WAITING_FOR_CONTROL_NUMBER')).toBe('control');
    expect(billStage('CONTROL_NUMBER_REQUESTED')).toBe('control');
    expect(billStage('WAITING_FOR_PAYMENT')).toBe('payable');
    expect(billStage('PARTIALLY_PAID')).toBe('part');
    expect(billStage('FULL_PAID')).toBe('paid');
    expect(billStage('OVERPAID')).toBe('paid');
    expect(billStage('EXPIRED')).toBe('stopped');
    expect(billStage('CONTROL_NUMBER_REJECTED')).toBe('stopped');
  });

  it('treats no status as newly raised and an unknown one as payable', () => {
    expect(billStage(null)).toBe('raised');
    expect(billStage('SOMETHING_NEW')).toBe('payable');
  });
});

describe('billStages', () => {
  it('counts every stage and works out its share', () => {
    const bills = rollUpBills(
      [
        row({ billDetailUid: 'b1', status: 'FULL_PAID' }),
        row({ billDetailUid: 'b2', status: 'FULL_PAID' }),
        row({ billDetailUid: 'b3', status: 'WAITING_FOR_PAYMENT' }),
        row({ billDetailUid: 'b4', status: 'EXPIRED' }),
      ],
      NOW,
    );

    const stages = billStages(bills);
    const at = (key: string) => stages.find((s) => s.key === key)!;

    expect(at('paid').count).toBe(2);
    expect(at('paid').percent).toBe(50);
    expect(at('payable').count).toBe(1);
    expect(at('stopped').count).toBe(1);
    expect(at('raised').count).toBe(0);
  });
});

describe('billIssues', () => {
  it('flags a rejected control number', () => {
    const group = issue([row({ status: 'CONTROL_NUMBER_REJECTED' })], 'rejected');
    expect(group.count).toBe(1);
  });

  it('flags a bill that expired with money still owed', () => {
    const group = issue([row({ expiredAt: daysFromNow(-3) })], 'expired');
    expect(group.count).toBe(1);
    expect(group.amountTzs).toBe(100);
  });

  it('does not call a fully paid bill expired', () => {
    const group = issue(
      [
        row({
          expiredAt: daysFromNow(-3),
          status: 'FULL_PAID',
          trxId: 'TRX-1',
          paidAmount: 100,
        }),
      ],
      'expired',
    );
    expect(group.count).toBe(0);
  });

  it('flags a bill expiring inside the week, but not one expiring later', () => {
    expect(issue([row({ expiredAt: daysFromNow(3) })], 'expiring').count).toBe(1);
    expect(issue([row({ expiredAt: daysFromNow(20) })], 'expiring').count).toBe(0);
  });

  it('flags a shortfall and values it at the balance', () => {
    const group = issue([row({ billAmount: 100, trxId: 'TRX-1', paidAmount: 40 })], 'shortfall');

    expect(group.count).toBe(1);
    expect(group.amountTzs).toBe(60);
  });

  it('flags an overpayment and values it at the excess', () => {
    const group = issue([row({ billAmount: 100, trxId: 'TRX-1', paidAmount: 130 })], 'overpaid');

    expect(group.count).toBe(1);
    expect(group.amountTzs).toBe(30);
  });

  it('flags a bill stuck at GePG for over a day, but not one sent today', () => {
    const stuck = { status: 'WAITING_FOR_CONTROL_NUMBER' };
    expect(issue([row({ ...stuck, generatedAt: daysFromNow(-3) })], 'stalled').count).toBe(1);
    expect(issue([row({ ...stuck, generatedAt: daysFromNow(0) })], 'stalled').count).toBe(0);
  });

  it('flags a bill raised a day ago that was never given a control number', () => {
    const group = issue(
      [row({ status: 'CREATED', controlNumber: undefined, generatedAt: daysFromNow(-5) })],
      'unsent',
    );
    expect(group.count).toBe(1);
  });

  it('flags a draft that has sat for days without being sent', () => {
    const group = issue(
      [row({ status: 'DRAFT', generatedAt: undefined, billCreatedAt: daysFromNow(-4) })],
      'unsent',
    );
    expect(group.count).toBe(1);
  });

  it('does not call a bill unsent once it has a control number', () => {
    const group = issue(
      [row({ status: 'CREATED', controlNumber: '991234567890', generatedAt: daysFromNow(-5) })],
      'unsent',
    );
    expect(group.count).toBe(0);
  });

  it('lets one bill carry two problems at once', () => {
    // Part paid AND expiring this week: two decisions, not one.
    const rows = [
      row({ billAmount: 100, expiredAt: daysFromNow(2), trxId: 'TRX-1', paidAmount: 40 }),
    ];

    expect(issue(rows, 'shortfall').count).toBe(1);
    expect(issue(rows, 'expiring').count).toBe(1);
  });

  it('keeps an empty issue in the list so the band does not reshuffle', () => {
    const groups = billIssues(rollUpBills([row({})], NOW));
    expect(groups).toHaveLength(8);
    expect(groups.every((g) => typeof g.count === 'number')).toBe(true);
  });

  it('puts the biggest money first inside a problem', () => {
    const group = issue(
      [
        row({ billDetailUid: 'small', billAmount: 10, finalBillItemEqvAmount: 10, expiredAt: daysFromNow(-1) }),
        row({ billDetailUid: 'big', billAmount: 900, finalBillItemEqvAmount: 900, expiredAt: daysFromNow(-1) }),
      ],
      'expired',
    );

    expect(group.bills.map((b) => b.uid)).toEqual(['big', 'small']);
  });
});

describe('outstandingAging', () => {
  it('drops each open bill in the bucket for its age', () => {
    const bills = rollUpBills(
      [
        row({ billDetailUid: 'b1', generatedAt: daysFromNow(-3) }),
        row({ billDetailUid: 'b2', generatedAt: daysFromNow(-20) }),
        row({ billDetailUid: 'b3', generatedAt: daysFromNow(-45) }),
        row({ billDetailUid: 'b4', generatedAt: daysFromNow(-200) }),
      ],
      NOW,
    );

    const buckets = outstandingAging(bills);
    expect(buckets.map((b) => b.count)).toEqual([1, 1, 1, 1]);
    expect(buckets.map((b) => b.amountTzs)).toEqual([100, 100, 100, 100]);
  });

  it('leaves out bills that owe nothing', () => {
    const bills = rollUpBills(
      [
        row({
          generatedAt: daysFromNow(-3),
          status: 'FULL_PAID',
          trxId: 'TRX-1',
          paidAmount: 100,
        }),
      ],
      NOW,
    );

    expect(outstandingAging(bills).every((b) => b.count === 0)).toBe(true);
  });

  it('leaves out a cancelled bill, which owes nothing collectable', () => {
    const bills = rollUpBills([row({ status: 'CANCELLED', generatedAt: daysFromNow(-3) })], NOW);

    expect(outstandingAging(bills).every((b) => b.count === 0)).toBe(true);
  });
});

describe('billingTotals', () => {
  it('adds up what was billed, what came in and what is still owed', () => {
    const bills = rollUpBills(
      [
        row({
          billDetailUid: 'b1',
          billAmount: 100,
          finalBillItemEqvAmount: 100,
          trxId: 'TRX-1',
          paidAmount: 100,
          status: 'FULL_PAID',
        }),
        row({ billDetailUid: 'b2', billAmount: 300, finalBillItemEqvAmount: 300 }),
      ],
      NOW,
    );

    const totals = billingTotals(bills);

    expect(totals.bills).toBe(2);
    expect(totals.billedTzs).toBe(400);
    expect(totals.collectedTzs).toBe(100);
    expect(totals.outstandingTzs).toBe(300);
    expect(totals.collectionRate).toBe(25);
    expect(totals.openBills).toBe(1);
  });

  it('counts a bill with two problems once as flagged', () => {
    const bills = rollUpBills(
      [row({ billAmount: 100, expiredAt: daysFromNow(2), trxId: 'TRX-1', paidAmount: 40 })],
      NOW,
    );

    expect(billingTotals(bills).flagged).toBe(1);
  });

  it('counts money lost to a dead bill', () => {
    const bills = rollUpBills(
      [row({ status: 'EXPIRED', billAmount: 500, finalBillItemEqvAmount: 500 })],
      NOW,
    );

    expect(billingTotals(bills).lostTzs).toBe(500);
    expect(billingTotals(bills).outstandingTzs).toBe(0);
  });

  it('does not divide by zero when nothing has been billed', () => {
    expect(billingTotals([]).collectionRate).toBe(0);
    expect(billingTotals([]).bills).toBe(0);
  });
});

describe('isOpen', () => {
  it('is false for a settled bill and for a dead one', () => {
    const [paid] = rollUpBills(
      [row({ status: 'FULL_PAID', trxId: 'TRX-1', paidAmount: 100 })],
      NOW,
    );
    const [dead] = rollUpBills([row({ status: 'CANCELLED' })], NOW);
    const [owing] = rollUpBills([row({})], NOW);

    expect(isOpen(paid)).toBe(false);
    expect(isOpen(dead)).toBe(false);
    expect(isOpen(owing)).toBe(true);
  });
});

describe('currenciesUsed', () => {
  it('lists each currency once, in order', () => {
    const bills = rollUpBills(
      [
        row({ billDetailUid: 'b1', currencyCode: 'TZS' }),
        row({ billDetailUid: 'b2', currencyCode: 'USD' }),
        row({ billDetailUid: 'b3', currencyCode: 'TZS' }),
      ],
      NOW,
    );

    expect(currenciesUsed(bills)).toEqual(['TZS', 'USD']);
  });
});

describe('roundMoney', () => {
  it('separates thousands and drops the decimals', () => {
    expect(roundMoney(1234567.89)).toBe('1,234,568');
    expect(roundMoney(0)).toBe('0');
    expect(roundMoney(null)).toBe('0');
    expect(roundMoney(undefined)).toBe('0');
  });
});
