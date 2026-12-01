import Swal from "sweetalert2";

// Small notification in the top-right corner (SweetAlert2 toast), for the
// result of something the person just did. It doesn't block the page.
//
//   showToast({ tone: "success", title: "Test email sent", text });
//   showToast({ tone: "loading", title: "Sending test email..." }); // stays until replaced
//
// Only one toast shows at a time: a new one replaces the current one, so a
// "loading" toast is followed by the success or error toast.
// A light tint per result instead of plain white (set as `background`
// because SweetAlert writes its own white background on the popup).
const TONES = {
  success: { background: "#f0fdf4", className: "is-success" },
  error: { background: "#fef2f2", className: "is-error" },
  loading: { background: "#f4f5f5", className: "is-loading" },
};

const customClass = (tone) => ({
  popup: `pd-swal-toast ${TONES[tone].className}`,
  title: "pd-swal-toast-title",
  htmlContainer: "pd-swal-toast-text",
});

const Toast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  didOpen: (toast) => {
    // Keep it open while the pointer is over it, so it can be read.
    toast.addEventListener("mouseenter", Swal.stopTimer);
    toast.addEventListener("mouseleave", Swal.resumeTimer);
  },
});

export function showToast({ tone = "success", title, text }) {
  if (tone === "loading") {
    return Toast.fire({
      title,
      text,
      background: TONES.loading.background,
      customClass: customClass("loading"),
      didOpen: () => Swal.showLoading(),
    });
  }

  // Errors stay longer (they tend to be longer and need reading) and can be
  // closed by hand.
  const isError = tone === "error";
  const key = isError ? "error" : "success";
  return Toast.fire({
    background: TONES[key].background,
    customClass: customClass(key),
    icon: key,
    title,
    text,
    timer: isError ? 8000 : 4000,
    timerProgressBar: true,
    showCloseButton: isError,
  });
}
