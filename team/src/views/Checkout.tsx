import { useState } from 'preact/hooks';
import { TEST_CARD, WORKSPACE_REF } from '../billing';
import { YOU, memberById } from '../demo';
import { grantTeam } from '../entitlement';
import { activeSeats, log } from '../store';

/**
 * The stand-in for Stripe Checkout, used when no payment link is configured so
 * the demo runs with no account and no keys. It follows the same steps a real
 * checkout does, line item, seat quantity, card, then a webhook that grants
 * the entitlement, and says plainly that nothing is charged.
 *
 * It shows no amount, because Team has no price (`src/core/plans.ts`). It used
 * to multiply by fourteen dollars on the page after one that said *Not set*.
 */
export function Checkout({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [seats, setSeats] = useState(Math.max(1, activeSeats()));
  const [state, setState] = useState<'form' | 'processing' | 'done'>('form');

  const pay = (): void => {
    setState('processing');
    // The pause stands in for the round trip and the webhook that follows it.
    setTimeout(() => {
      grantTeam(seats);
      log('checkout.completed', `checkout.session.completed, Team, ${seats} seats`);
      log('billing.entitlement_issued', `Entitlement issued for ${seats} seats, expires in 24h`);
      setState('done');
    }, 900);
  };

  if (state === 'done') {
    return (
      <section class="checkout">
        <div class="panel checkout-done">
          <h1>Nothing was charged</h1>
          <p>
            In the real thing Stripe would send <code>checkout.session.completed</code>, the
            billing service would write the entitlement, and the client would fetch a fresh
            token. The demo has skipped to the end of that: the workspace is shared from now
            on.
          </p>
          <button type="button" class="primary" onClick={onDone}>
            Open the spaces
          </button>
        </div>
      </section>
    );
  }

  return (
    <section class="checkout">
      <div class="demo-note">
        A stand-in for Stripe Checkout. No card is charged, nothing is sent anywhere, and
        no account is created.
      </div>

      <div class="panel checkout-card">
        <header class="checkout-top">
          <h1>Kona Team</h1>
          <span class="mark-meta">{memberById(YOU).email}</span>
        </header>

        <div class="line">
          <div>
            <strong>Kona Team</strong>
            <span class="mark-meta">per seat, and the price is not set</span>
          </div>
          <div class="qty">
            <button
              type="button"
              class="action"
              onClick={() => setSeats(Math.max(1, seats - 1))}
              disabled={state !== 'form'}
            >
              −
            </button>
            <span>{seats}</span>
            <button
              type="button"
              class="action"
              onClick={() => setSeats(seats + 1)}
              disabled={state !== 'form'}
            >
              +
            </button>
          </div>
        </div>

        <div class="line line-total">
          <strong>Due today</strong>
          <strong>Nothing, this is a demo</strong>
        </div>

        <label>
          Card number
          <input type="text" value={TEST_CARD.number} readOnly />
        </label>
        <div class="row">
          <label>
            Expiry
            <input type="text" value={TEST_CARD.expiry} readOnly />
          </label>
          <label>
            CVC
            <input type="text" value={TEST_CARD.cvc} readOnly />
          </label>
        </div>
        <p class="subtle">
          Stripe&rsquo;s published test card, prefilled. It only works in test mode.
        </p>

        <button type="button" class="primary wide" onClick={pay} disabled={state !== 'form'}>
          {state === 'processing' ? 'Processing…' : 'Pretend to pay'}
        </button>
        <button type="button" class="action wide" onClick={onCancel} disabled={state !== 'form'}>
          Cancel
        </button>

        <p class="subtle">
          <code>client_reference_id={WORKSPACE_REF}</code> travels with the payment, so the
          webhook knows which workspace to grant.
        </p>
      </div>
    </section>
  );
}
