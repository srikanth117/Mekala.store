const statusSteps = [
  ["confirmed", "Confirmed"],
  ["preparing", "Preparing"],
  ["ready", "Ready"],
  ["out_for_delivery", "Out for delivery"],
  ["delivered", "Delivered"],
  ["completed", "Completed"],
];

export function getOrderTitle(order) {
  const names = order.items?.map((item) => item.name).filter(Boolean) || [];
  if (!names.length) return "Order";
  const visibleNames = names.slice(0, 2);
  const additionalCount = names.length - visibleNames.length;
  return `${visibleNames.join(", ")}${additionalCount ? ` +${additionalCount} more` : ""}`;
}

export function getOrderStatusLabel(status) {
  if (status === "pending_confirmation" || status === "pending") return "Waiting for confirmation";
  if (status === "cancelled") return "Cancelled";
  return statusSteps.find(([value]) => value === status)?.[1] || status || "Status unavailable";
}

export default function OrderProgress({ status }) {
  if (status === "cancelled") {
    return <p className="order-progress-cancelled">This order was cancelled.</p>;
  }

  const currentStep = statusSteps.findIndex(([value]) => value === status);
  return (
    <div className="order-progress" aria-label={`Order status: ${getOrderStatusLabel(status)}`}>
      <p className="order-progress-current">{getOrderStatusLabel(status)}</p>
      <ol>
        {statusSteps.map(([value, label], index) => (
          <li className={index <= currentStep ? "is-complete" : ""} key={value}>
            <span aria-hidden="true">{index < currentStep ? "✓" : index === currentStep ? "●" : ""}</span>
            <small>{label}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}
