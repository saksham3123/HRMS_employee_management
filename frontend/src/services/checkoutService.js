const API_BASE_URL = "http://localhost:3000/api/public";
const RAZORPAY_SCRIPT_URL =
  "https://checkout.razorpay.com/v1/checkout.js";

async function postPublic(endpoint, body) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.message || "Checkout could not be started.");
  }

  return data;
}

function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) {
      resolve();
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.onload = resolve;
    script.onerror = () =>
      reject(new Error("Razorpay checkout could not be loaded."));
    document.body.appendChild(script);
  });
}

export async function startCheckout(order) {
  const checkout = await postPublic("/checkout/order", order);

  if (checkout.free) return checkout;

  await loadRazorpayScript();

  return new Promise((resolve, reject) => {
    const razorpay = new window.Razorpay({
      key: checkout.keyId,
      order_id: checkout.orderId,
      amount: checkout.amount,
      currency: checkout.currency,
      name: "PeopleDesk",
      description: `${checkout.planName} plan`,
      theme: { color: "#D47E30" },
      prefill: {
        name: order.admin.name,
        email: order.admin.email,
      },

  
      handler: async (paymentResponse) => {
        try {
          const verified = await postPublic(
            "/checkout/verify",
            paymentResponse
          );
          resolve(verified);
        } catch (error) {
          reject(error);
        }
      },
      modal: {
        ondismiss: async () => {
  await postPublic("/checkout/cancel", {
    orderId: checkout.orderId,
  }).catch(() => {});

  reject(new Error("Checkout closed before payment was confirmed."));
},
      },
    });

    razorpay.open();
  });
}
