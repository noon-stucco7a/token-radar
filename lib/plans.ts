// Farm plans: what a reader should actually do about one protocol.
//
// A plan is generated from the protocol's own record — its category, its
// chains, its size and its age — never from a hand-kept list of names, so
// the same code writes a sensible plan for a protocol nobody has heard of
// yet. Every step names the action, what it costs and how long it takes;
// a plan is six steps, or seven when the protocol lives on two or more
// chains and a second-chain position is worth planting.

import type { ProtocolRecord } from './snapshot.ts';

/** What the core position costs, scaled to the protocol's size. */
function stakeFor(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 300;
  if (tvlUsd >= 250_000_000) return 200;
  if (tvlUsd >= 50_000_000) return 120;
  if (tvlUsd >= 10_000_000) return 80;
  return 50;
}

/** How long a position should season, from the protocol's age. */
function holdWindowDays(ageDays: number | null): number {
  if (ageDays === null) return 45;
  if (ageDays < 120) return 75;
  if (ageDays < 400) return 60;
  return 45;
}

/** The asset a wallet needs for gas on a chain, where the name is stable. */
const GAS_ASSET: Record<string, string> = {
  Ethereum: 'ETH',
  Base: 'ETH',
  Arbitrum: 'ETH',
  Optimism: 'ETH',
  Linea: 'ETH',
  Scroll: 'ETH',
  'zkSync Era': 'ETH',
  Mantle: 'MNT',
  Solana: 'SOL',
  Binance: 'BNB',
  Polygon: 'POL',
  Avalanche: 'AVAX',
  Sui: 'SUI',
  Aptos: 'APT',
  Tron: 'TRX',
  Gnosis: 'xDAI',
  Fantom: 'FTM',
  Monad: 'MON',
  Stellar: 'XLM',
};

/** The chain a plan is anchored on: the first the record names. */
function homeChain(p: ProtocolRecord): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its primary chain';
}

interface Playbook {
  /** The main position, in one sentence with the stake and chain filled in. */
  open: (name: string, stake: number, chain: string) => string;
  /** A second, different kind of interaction in the same protocol. */
  deepen: (name: string, stake: number, chain: string) => string;
  /** The repeating weekly habit, phrased after "every week, ". */
  habit: string;
  /** The risk that matters most for this kind of protocol. */
  hazard: string;
}

/** Playbooks keyed by lower-cased category groups. */
const PLAYBOOKS: { categories: string[]; book: Playbook }[] = [
  {
    categories: ['dexs', 'dex aggregator', 'trading app', 'telegram bot'],
    book: {
      open: (name, stake, chain) => `Add $${stake} of liquidity to the deepest USDC pool ${name} runs on ${chain}, preferring a stable pair so the position is about volume, not price bets.`,
      deepen: (name, _stake, chain) => `Make three modest swaps through ${name}'s own front end on ${chain} across two different days, so the wallet reads as a trader as well as a liquidity provider.`,
      habit: 'check the pool position and collect any fees it earned',
      hazard: 'Impermanent loss is the cost of this farm: if the pair drifts apart the position quietly underperforms simply holding, so stable pairs are the default.',
    },
  },
  {
    categories: ['lending', 'uncollateralized lending', 'lending aggregator'],
    book: {
      open: (name, stake, chain) => `Supply $${stake} of USDC to ${name} on ${chain} and leave it untouched; a deposit that sits still is the behaviour lending markets reward.`,
      deepen: (name) => `Borrow roughly a fifth of the deposit back from ${name}, hold it three days, then repay in full, so the wallet has used both sides of the market.`,
      habit: 'glance at the position health and add a small top-up deposit',
      hazard: 'A borrow is a liquidation risk with a timer: keep it small, and recheck the health factor after any sharp market drop before doing anything else.',
    },
  },
  {
    categories: ['cdp', 'cdp manager'],
    book: {
      open: (name, stake, chain) => `Open a vault in ${name} on ${chain} with $${stake} of collateral and mint a conservative slice of its stablecoin against it, well inside the safety line.`,
      deepen: (name) => `Place the minted stablecoin into ${name}'s own savings or stability module when it offers one, so both minting and holding are on the wallet's record.`,
      habit: 'check the collateral ratio and repay a slice or top up once',
      hazard: 'A vault is a debt, not a deposit: volatile collateral can fall to the liquidation line in hours, so the minted amount stays deliberately modest.',
    },
  },
  {
    categories: ['derivatives', 'perpetuals', 'options', 'options vault', 'synthetics', 'interest rate derivatives'],
    book: {
      open: (name, stake, chain) => `Deposit $${stake} of USDC as margin on ${name} on ${chain} and open one small 1x position hedged by an equal spot holding, so the farm is volume, not direction.`,
      deepen: (name) => `Close the hedge and reopen it once on ${name} a few days later, so the record shows completed trades rather than a single resting deposit.`,
      habit: 'roll or resize the hedged position once, keeping it at 1x',
      hazard: 'Funding payments bleed a held hedge and leverage turns small errors into liquidations; this plan never exceeds 1x and never runs unhedged.',
    },
  },
  {
    categories: ['yield', 'yield aggregator', 'liquidity manager', 'leveraged farming', 'farm', 'basis trading', 'risk curators', 'onchain capital allocator'],
    book: {
      open: (name, stake, chain) => `Deposit $${stake} of USDC into the flagship vault ${name} offers on ${chain} and keep the vault shares sitting in the wallet.`,
      deepen: (name) => `Claim whatever rewards ${name} has accrued once and restake them in the same wallet, so the claim itself is part of the record.`,
      habit: 'claim or compound the accrued rewards once',
      hazard: 'Vault yield is a strategy result, not interest: it can print negative in a bad week, and leveraged variants can be liquidated outright.',
    },
  },
  {
    categories: ['restaking', 'liquid restaking', 'staking pool', 'liquid staking', 'staking hub'],
    book: {
      open: (name, stake, chain) => `Stake $${stake} worth of ${chain}'s staking asset through ${name} and hold the receipt token in the wallet rather than flipping it.`,
      deepen: (name) => `Put the receipt token to work only where ${name} itself directs, such as its own restaking or rewards module, not in an unrelated third-party farm.`,
      habit: 'check the receipt token exchange rate and any points balance once',
      hazard: 'Unstaking can queue for a week or more and slashing is a real, if rare, cost; never stake money that might be needed back on a schedule.',
    },
  },
  {
    categories: ['cross chain bridge', 'bridge aggregator', 'canonical bridge'],
    book: {
      open: (name, stake, chain) => `Bridge $${stake} of USDC through ${name} to ${chain}, then put the bridged funds to one real use on the far side instead of letting them idle.`,
      deepen: (name, stake) => `Bridge about a third of the amount back through ${name} the following week, so the wallet shows a round trip rather than a one-way exit.`,
      habit: 'make one small bridge transfer in either direction',
      hazard: 'Bridges are historically the most attacked contracts in the industry: use only the protocol\'s own interface, and test with a small amount first.',
    },
  },
  {
    categories: ['chain', 'layer 2', 'layer 1'],
    book: {
      open: (name, stake, chain) => `Bridge $${stake} of USDC to ${chain} and treat it as this wallet's home for the season, keeping a small gas balance there at all times.`,
      deepen: (name) => `Use two or three of the chain's native applications, its main exchange and lending market among them, with small amounts, so the wallet reads as a resident of ${name}'s ecosystem.`,
      habit: 'make one transaction inside a native application',
      hazard: 'A young chain means young contracts and thin audits, and its bridges are the weak point; size the whole position as an experiment.',
    },
  },
  {
    categories: ['rwa', 'rwa lending'],
    book: {
      open: (name, stake, chain) => `Finish any onboarding ${name} asks for on ${chain}, then mint a first $${stake} of its yield-bearing asset and hold it.`,
      deepen: (name) => `Hold the minted asset through one full payout or reporting cycle on ${name} before adding a cent more, so the first cycle proves the mechanics.`,
      habit: 'check the asset\'s reported value and payout notices once',
      hazard: 'Real-world asset products can require identity checks and redeem only on fixed windows; treat the position as locked money, not savings.',
    },
  },
  {
    categories: ['prediction market', 'gambling'],
    book: {
      open: (name, stake) => `Fund the wallet with $${stake} on ${name} and spread it across small positions in two or three of its most liquid markets.`,
      deepen: (name) => `Hold at least one position on ${name} all the way to settlement, so the record includes a completed market, win or lose.`,
      habit: 'place or adjust one market position',
      hazard: 'A prediction stake is spent money with a possible payout, not a deposit: any single position can settle at zero, so stakes stay small.',
    },
  },
  {
    categories: ['launchpad', 'ido platform'],
    book: {
      open: (name, stake, chain) => `Register the wallet for one open sale or allowlist on ${name} on ${chain} and complete its listed tasks, staking the $${stake} minimum only if the sale requires it.`,
      deepen: (name) => `Take part in one actual launch on ${name} with a small amount, or keep the completed registration on record if no launch is currently open.`,
      habit: 'check for newly opened registrations once',
      hazard: 'No honest launchpad sells a guaranteed allocation for a fee; anyone promising one is running a scam, whatever their page looks like.',
    },
  },
  {
    categories: ['stablecoin issuer', 'dual-token stablecoin', 'algo-stables', 'stablecoin wrapper'],
    book: {
      open: (name, stake, chain) => `Mint or deposit $${stake} of the stable asset through ${name} on ${chain} and simply hold it in the wallet.`,
      deepen: (name, _stake, chain) => `Add a small liquidity position for the stable asset in ${name}'s main pool on ${chain} if it keeps one, so the wallet both holds and supports it.`,
      habit: 'check the asset\'s market price against its peg once',
      hazard: 'A stablecoin can lose its peg and some never recover it; watch the price rather than the balance, and keep the position small.',
    },
  },
  {
    categories: ['payments', 'crypto card issuer', 'on-chain payments', 'neobank'],
    book: {
      open: (name, stake) => `Open an account with ${name}, complete the identity check it requires, and load $${stake} or the smallest amount it accepts.`,
      deepen: (name) => `Make one ordinary payment or transfer through ${name}, so the account shows genuine use rather than a parked balance.`,
      habit: 'make one small payment or top-up',
      hazard: 'Payment products require identity verification and are not offered in every country; confirm eligibility before moving any money in.',
    },
  },
  {
    categories: ['insurance'],
    book: {
      open: (name, stake, chain) => `Buy $${stake} of cover from ${name} on ${chain} against one large, well-known protocol and hold the policy to its expiry.`,
      deepen: (name) => `Renew or extend the cover once when it lapses, so the wallet reads as a continuing customer of ${name} rather than a one-off.`,
      habit: 'check the policy status once',
      hazard: 'Cover pays only on the exact events its terms name; the exclusions matter more than the headline, so read them before buying.',
    },
  },
  {
    categories: ['indexes', 'nft lending', 'nft marketplace', 'gaming', 'social', 'ai', 'infrastructure', 'oracle', 'privacy', 'wallet', 'aggregator'],
    book: {
      open: (name, stake, chain) => `Make the core deposit or purchase ${name} is built around, $${stake} of USDC on ${chain}, and keep the resulting position in the wallet.`,
      deepen: (name, _stake, chain) => `Come back and make a second, different kind of interaction inside ${name} on ${chain}, so the wallet shows varied, returning use.`,
      habit: 'make one qualifying interaction inside the product',
      hazard: 'A less standard product deserves a smaller first position: read its risk or documentation page before sizing anything up.',
    },
  },
];

/** The playbook a protocol follows: its category's, or the plain deposit plan. */
function playbookFor(p: ProtocolRecord): Playbook {
  const wanted = (p.category ?? '').toLowerCase();
  for (const entry of PLAYBOOKS) {
    if (entry.categories.includes(wanted)) return entry.book;
  }
  return {
    open: (name, stake, chain) => `Deposit $${stake} of USDC into ${name}'s main product on ${chain} and keep the position open and untouched.`,
    deepen: (name, _stake, chain) => `Make one more interaction of a different kind inside ${name} on ${chain} a few days later, so the wallet shows varied use, not a single deposit.`,
    habit: 'make one qualifying interaction inside the product',
    hazard: 'An unfamiliar product keeps the smallest position on this board until its mechanics are proven; read its risk page before adding funds.',
  };
}

/**
 * Build the plan for one protocol: wallet first, the category's core and
 * second moves, a second-chain step when the protocol spans chains, the
 * weekly habit, the hold, the hazard, and the exit hygiene. Each step is a
 * single string carrying its action, its cost and its time.
 */
export function farmPlan(p: ProtocolRecord, ageDays: number | null): string[] {
  const chain = homeChain(p);
  const gas = GAS_ASSET[chain] ?? 'the chain\'s native gas asset';
  const stake = stakeFor(p.tvlUsd);
  const hold = holdWindowDays(ageDays);
  const book = playbookFor(p);
  const steps: string[] = [
    `Set up a dedicated farming wallet, write its seed phrase on paper and keep it offline, then fund it with ${gas} for gas on ${chain}. Cost: under $3 of gas. Time: 10 minutes.`,
    `${book.open(p.name, stake, chain)} Cost: $${stake} of capital plus roughly $${stake >= 200 ? 8 : 4} of gas. Time: 15 minutes.`,
    `${book.deepen(p.name, stake, chain)} Cost: about $3 of gas. Time: 10 minutes.`,
  ];
  if (p.chains.length > 1) {
    const second = p.chains[1]!;
    steps.push(
      `Repeat the core position on ${second} at half size, about $${Math.round(stake / 2)}: a wallet active on two of ${p.name}'s chains reads as a resident, not a drive-by. Cost: about $4 of gas. Time: 15 minutes.`,
    );
  }
  steps.push(
    `Every week, ${book.habit}, on the same weekday each time, so the pattern reads as a habit rather than a burst. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days, so it appears in several of the protocol's weekly snapshots instead of flashing in and out. Cost: the $${stake} stake stays deployed. Time: ${hold} days.`,
    `Main risk: ${book.hazard} Cost: nothing to read before starting. Time: 10 minutes.`,
    `When it is time to leave, claim or withdraw only through links on ${p.name}'s own site, and keep a log of the wallet, the dates and every transaction so the farm can be repeated or unwound cleanly. Cost: no fee; never pay anyone to claim. Time: 10 minutes.`,
  );
  // The gate reads each step at 20..600 characters once trimmed. A very
  // long protocol name could push a step past the cap, so clamp defensively
  // rather than gamble a whole board on one row's name.
  return steps.map((s) => (s.length > 600 ? `${s.slice(0, 596)}...` : s));
}
