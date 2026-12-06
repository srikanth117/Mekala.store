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

  return (
    <AccountPage title="My offers" description="Special offers for your first few orders.">
      <section className="account-card">
        {personalDiscounts.length > 0 && (
          <div className="account-offer-grid">
            {personalDiscounts.map((discount) => (
              <article className="account-offer-card" key={discount.discountId}>
                <span className="account-badge">PERSONAL SPECIAL</span>
                <h3>{discount.title || "Exclusive customer offer"}</h3>
                <strong>{discount.discountType === "fixed" ? `${formatPrice(discount.discountValue)} off` : `${discount.discountValue}% off`}</strong>
                <p>{discount.expiresAt ? `Valid until ${discount.expiresAt}.` : "No expiry date."}</p>
                <span className={`offer-status is-${discount.status}`}>{discount.status}</span>
                {discount.status === "available" && <a className="account-offer-action" href={`/checkout?discount=${encodeURIComponent(discount.discountId)}`}>Apply</a>}
              </article>
            ))}
          </div>
        )}
        {!personalDiscountLoading && (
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
                <article className="account-offer-card" key={offer.title}>
                  <span className="account-badge">ORDER {index + 1}</span>
                  <h3>{offer.title}</h3>
                  <strong>{offer.discount}</strong>
                  <p>{offer.details}</p>
                  <span className="offer-status">{status}</span>
                </article>
              );
            })}
          </div>
        )}
        <p className="account-offer-note muted-copy small-copy">
          Offer eligibility is confirmed from completed orders and active personal discounts.
        </p>
        <a className="button button-primary" href="/products">Shop fresh cuts</a>
      </section>
    </AccountPage>
  );
}
