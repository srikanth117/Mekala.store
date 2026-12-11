import { useEffect, useState } from "react";
import AccountPage from "../layouts/AccountPage.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { getPersonalDiscounts, getRewardProgress } from "../services/orderService.js";
import { formatPrice } from "../utils/formatPrice.js";

const offers = [
  { title: "First order", discount: "30% off", details: "Enjoy 30% off your first completed order." },
  { title: "Second order", discount: "20% off", details: "A thank-you offer for your second completed order." },
  { title: "Third order", discount: "10% off", details: "Enjoy 10% off your third completed order." },
];

export default function MyOffers() {
  const { user } = useAuth();
  const [personalDiscounts, setPersonalDiscounts] = useState([]);
  const [personalDiscountLoading, setPersonalDiscountLoading] = useState(true);
  const [rewardProgress, setRewardProgress] = useState(null);
  const [rewardLoading, setRewardLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!user) {
      setPersonalDiscounts([]);
      setPersonalDiscountLoading(false);
      setRewardLoading(false);
      return () => { active = false; };
    }
    setPersonalDiscountLoading(true);
    setRewardLoading(true);
    getPersonalDiscounts(user)
      .then((discounts) => { if (active) setPersonalDiscounts(discounts); })
      .catch(() => { if (active) setPersonalDiscounts([]); })
      .finally(() => { if (active) setPersonalDiscountLoading(false); });
    getRewardProgress(user)
      .then((progress) => { if (active) setRewardProgress(progress); })
      .catch(() => { if (active) setRewardProgress(null); })
      .finally(() => { if (active) setRewardLoading(false); });
    return () => { active = false; };
  }, [user?.uid]);

  const activePersonalOffers = personalDiscounts.filter((discount) => discount.status === "available");
  const activeReward = rewardProgress?.nextDiscountPercent
    ? { title: "Account reward", discount: `${rewardProgress.nextDiscountPercent}% off`, details: "Available on your next eligible completed order." }
    : null;
  const remainingOffers = activePersonalOffers.length + (activeReward ? 1 : 0);

  return (
    <AccountPage title="My offers" description="View, track, and apply rewards available to your account.">
      <section className="my-offers-page">
        <div className="my-offers-summary">
          <div className="my-offers-summary-copy">
            <span className="my-offers-kicker">AVAILABLE NOW</span>
            <h2>{remainingOffers} {remainingOffers === 1 ? "offer" : "offers"} remaining</h2>
            <p>{remainingOffers > 0 ? "Use your available savings on your next order." : "New offers can become available after completed orders."}</p>
          </div>
          <div className="my-offers-summary-count" aria-label={`${remainingOffers} offers remaining`}>
            <strong>{remainingOffers}</strong>
            <span>{remainingOffers === 1 ? "offer" : "offers"} left</span>
          </div>
        </div>

        <section className="my-offers-active" aria-labelledby="active-offers-title">
          <div className="my-offers-section-heading">
            <div>
              <span>READY TO USE</span>
              <h2 id="active-offers-title">Active offers</h2>
            </div>
            <span className="my-offers-live-count">{remainingOffers} remaining</span>
          </div>
          <div className="my-offers-active-grid">
            {activeReward && (
              <article className="my-offer-card is-reward">
                <span className="my-offer-badge">ACCOUNT REWARD</span>
                <div className="my-offer-value">
                  <strong>{activeReward.discount}</strong>
                  <span>Account reward</span>
                </div>
                <p>{activeReward.details}</p>
                <span className="offer-status">Available</span>
                <a className="my-offer-action" href="/checkout">Use on checkout</a>
              </article>
            )}
            {activePersonalOffers.map((discount) => {
              const discountValue = discount.discountType === "fixed"
                ? `${formatPrice(discount.discountValue)} off`
                : `${discount.discountValue}% off`;
              return (
                <article className="my-offer-card is-personal" key={discount.discountId || discount.id}>
                  <span className="my-offer-badge">PERSONAL SPECIAL</span>
                  <div className="my-offer-value">
                    <strong>{discountValue}</strong>
                    <span>{discount.title || "Exclusive customer offer"}</span>
                  </div>
                  {discount.description && <p>{discount.description}</p>}
                  {!discount.description && <p>{discount.expiresAt ? `Valid until ${discount.expiresAt}.` : "No expiry date."}</p>}
                  <span className="offer-status">Available</span>
                  <a className="my-offer-action" href={`/checkout?discount=${encodeURIComponent(discount.discountId || discount.id)}`}>Apply offer</a>
                </article>
              );
            })}
            {!activeReward && activePersonalOffers.length === 0 && (
              <div className="my-offers-empty">
                <span aria-hidden="true">✦</span>
                <div>
                  <h3>No active offers right now</h3>
                  <p>Complete more orders or check back for a personal special.</p>
                </div>
                <a className="button button-primary" href="/products">Shop fresh cuts</a>
              </div>
            )}
          </div>
        </section>

        {!personalDiscountLoading && (
          <section className="my-offers-progress" aria-labelledby="order-rewards-title">
            <div className="my-offers-section-heading">
              <div>
                <span>YOUR ORDER JOURNEY</span>
                <h2 id="order-rewards-title">First three order rewards</h2>
              </div>
            </div>
            <div className="account-offer-grid">
            {offers.map((offer, index) => {
              const redemption = rewardProgress?.rewardRedemptions?.find((item) => item.rewardIndex === index);
              const status = rewardLoading
                ? "Checking"
                : redemption?.status === "used"
                  ? "Used"
                  : redemption?.status === "reserved"
                    ? "Applied"
                    : rewardProgress?.restoredRewardIndices?.includes(index)
                      || index === (rewardProgress?.rewardLevelCount ?? rewardProgress?.completedOrders ?? 0)
                      ? "Available"
                      : "Upcoming";
              return (
                <article className={`account-offer-card is-${status.toLowerCase()}`} key={offer.title}>
                  <span className="account-badge">ORDER {index + 1}</span>
                  <h3>{offer.title}</h3>
                  <strong>{offer.discount}</strong>
                  <p>{offer.details}</p>
                  <span className="offer-status">{status}</span>
                </article>
              );
            })}
            </div>
          </section>
        )}
      </section>
    </AccountPage>
  );
}
