import { useEffect, useState } from "react";
import { useAuth } from "../hooks/useAuth.js";
import AccountPage from "../layouts/AccountPage.jsx";
import {
  subscribeToPersonalDiscounts,
  subscribeToRewardProgress,
} from "../services/orderService.js";
import { formatPrice } from "../utils/formatPrice.js";
import "../styles/Rewards.css";

const orderRewards = [
  { order: "First order", discount: "30% off" },
  { order: "Second order", discount: "20% off" },
  { order: "Third order", discount: "10% off" },
];

export default function Rewards() {
  const { user } = useAuth();
  const [progress, setProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [personalDiscounts, setPersonalDiscounts] = useState([]);
  const [personalDiscountLoading, setPersonalDiscountLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let unsubscribePersonal = () => {};
    let unsubscribeProgress = () => {};
    if (!user) {
      setProgress(null);
      setPersonalDiscounts([]);
      setLoading(false);
      setPersonalDiscountLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setPersonalDiscountLoading(true);
    setError("");
    unsubscribeProgress = subscribeToRewardProgress(
      user,
      (result) => {
        if (!active) return;
        setProgress(result);
        setLoading(false);
      },
      (loadError) => {
        if (!active) return;
        setError(loadError?.message || "Could not load your rewards.");
        setLoading(false);
      },
    );
    unsubscribePersonal = subscribeToPersonalDiscounts(
      user,
      (discounts) => {
        if (!active) return;
        setPersonalDiscounts(discounts);
        setPersonalDiscountLoading(false);
      },
      (loadError) => {
        if (!active) return;
        setError(loadError?.message || "Could not load your personal offers.");
        setPersonalDiscountLoading(false);
      },
    );
    return () => {
      active = false;
      unsubscribePersonal();
      unsubscribeProgress();
    };
  }, [user?.uid, user?.phoneNumber]);

  const completedOrders = progress?.completedOrders || 0;
  const rewardLevelCount = progress?.rewardLevelCount ?? completedOrders;
  const currentReward = orderRewards[rewardLevelCount];
  const rewardsLeft = progress?.accountVerified ? Math.max(0, 3 - rewardLevelCount) : null;
  const statusLabels = {
    available: "Available",
    applied: "Applied",
    used: "Used",
    expired: "Expired",
    inactive: "Inactive",
  };
  const usedRewards = (progress?.rewardRedemptions || []).filter((reward) => reward.status === "used");

  return (
    <AccountPage title="My rewards" description="Your reward level is based on completed orders from your verified phone number.">
      <section className="rewards-page">
        <section aria-label="Rewards account status" className="rewards-account-card">
          <div className="rewards-account-title">
            <span aria-hidden="true" className="rewards-gift-icon">✦</span>
            <span>YOUR REWARDS</span>
          </div>
          <h2>Welcome{user?.displayName || user?.name ? `, ${user.displayName || user.name}` : ""}!</h2>
          {progress?.verifiedPhone
            ? <p>Verified phone: <strong>{progress.verifiedPhone}</strong></p>
            : <p>Signed-in account rewards are available based on completed orders.</p>}
          {(loading || personalDiscountLoading) && <p role="status">Checking completed orders and personal specials…</p>}
          {!loading && rewardsLeft !== null && <p><strong>Rewards left: {rewardsLeft}</strong></p>}
          {!loading && currentReward && <p>{completedOrders} completed · Next reward: {currentReward.discount}.</p>}
          {!loading && !currentReward && progress?.accountVerified && <p>All three order rewards have been completed.</p>}
        </section>

        {error && <p className="rewards-notice is-error" role="alert">{error}</p>}
        {!error && <p className="rewards-notice" role="note">
          Order progress is based on orders completed by the store. A reward used on an order is recorded at placement; UPI rewards remain reserved until payment is verified.
        </p>}

        {!personalDiscountLoading && personalDiscounts.length > 0 && (
          <section aria-labelledby="personal-offers-title" className="rewards-personal-section">
            <div className="rewards-personal-heading">
              <div>
                <span className="rewards-personal-kicker">SPECIAL FOR YOU</span>
                <h2 id="personal-offers-title">Personal Offers</h2>
              </div>
            </div>
            <div className="rewards-personal-list">
              {personalDiscounts.map((discount) => {
                const status = discount.status || "inactive";
                const statusLabel = statusLabels[status] || "Inactive";
                const discountText = discount.discountType === "fixed"
                  ? `${formatPrice(discount.discountValue ?? 0)} off`
                  : `${discount.discountValue ?? 0}% off`;
                return (
                  <article className="rewards-personal-card" key={discount.discountId}>
                    <div className="rewards-personal-icon" aria-hidden="true">★</div>
                    <div className="rewards-personal-copy">
                      <strong>{discount.title || "Exclusive customer offer"}</strong>
                      <h3>{discountText}</h3>
                      {discount.description && <p>{discount.description}</p>}
                      <div className="rewards-personal-conditions">
                        <span>Minimum purchase {formatPrice(discount.minimumOrderAmount || 0)}</span>
                        <span>{Number(discount.maximumDiscountAmount || 0) > 0
                          ? `Maximum discount ${formatPrice(discount.maximumDiscountAmount)}`
                          : "No maximum discount"}</span>
                        <span>{discount.expiresAt ? `Expires ${discount.expiresAt}` : "No expiry date"}</span>
                      </div>
                    </div>
                    <div className="rewards-personal-actions">
                      <span className={`rewards-personal-status is-${status}`}>{statusLabel}</span>
                      {status === "available" && (
                        <a
                          className="rewards-personal-action"
                          href={`/checkout?discount=${encodeURIComponent(discount.discountId)}`}
                        >
                          Apply
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <section aria-labelledby="rewards-tiers-title" className="rewards-tiers">
          <h2 id="rewards-tiers-title">Your first three orders</h2>
          <div className="rewards-tier-grid">
            {orderRewards.map((reward, index) => (
              <article className="rewards-tier-card" key={reward.order}>
                <span aria-hidden="true" className="rewards-tier-number">{index + 1}</span>
                <p>{reward.order}</p>
                <h3>{reward.discount}</h3>
                <span className="rewards-tier-caption">
                  {loading
                    ? "Checking reward status"
                    : progress?.rewardRedemptions?.find((item) => item.rewardIndex === index)?.status === "used"
                      ? "Used"
                      : progress?.rewardRedemptions?.find((item) => item.rewardIndex === index)?.status === "reserved"
                        ? "Applied"
                        : progress?.restoredRewardIndices?.includes(index)
                          ? "Available after cancellation"
                      : index < rewardLevelCount
                        ? "Completed"
                        : index === rewardLevelCount
                        ? "Available on your next order"
                        : progress?.accountVerified
                          ? "Unlocked after the previous order"
                          : "Verify your phone to unlock"}
                </span>
              </article>
            ))}
          </div>
        </section>
        {usedRewards.length > 0 && (
          <section aria-labelledby="used-rewards-title" className="rewards-used-section">
            <h2 id="used-rewards-title">Used Rewards</h2>
            <div className="rewards-used-list">
              {usedRewards.map((reward) => (
                <article className="rewards-used-card" key={reward.rewardId}>
                  <strong>{reward.rewardIndex + 1}{reward.rewardIndex === 0 ? "st" : reward.rewardIndex === 1 ? "nd" : "rd"} order reward</strong>
                  <span>{reward.discountPercent}% off</span>
                  <small>Order #{reward.orderId?.slice(-8) || "—"}</small>
                </article>
              ))}
            </div>
          </section>
        )}
      </section>
    </AccountPage>
  );
}
