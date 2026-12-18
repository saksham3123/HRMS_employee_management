import Swal from "sweetalert2";

export function showSuccessAlert(title, text) {
  const openAlert = () => Swal.fire({
    icon: "success",
    titleText: title,
    text,
    confirmButtonText: "OK",
    buttonsStyling: false,
    customClass: {
      popup: "pd-swal-popup",
      title: "pd-swal-title",
      htmlContainer: "pd-swal-text",
      actions: "pd-swal-actions",
      confirmButton: "pd-swal-button is-primary",
    },
  });

  // A native form dialog sits above SweetAlert until it finishes closing.
  const dialog = document.querySelector("dialog.pd-modal[open]");
  if (dialog) {
    dialog.addEventListener("close", openAlert, { once: true });
    return;
  }
  return openAlert();
}
