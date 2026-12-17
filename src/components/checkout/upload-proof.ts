// XHR exposes upload progress on Safari as well as Chromium. Progress means
// bytes sent, not that staff received (or approved) a payment.
export function uploadPaymentProof(orderId: string, file: File, revision: number | null, progress: (percent: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/account/orders/${encodeURIComponent(orderId)}/payment-proof`);
    request.responseType = "json";
    request.timeout = 120_000;
    request.setRequestHeader("Content-Type", file.type);
    if (revision) request.setRequestHeader("X-Payment-Proof-Revision", String(revision));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total) progress(Math.floor(100 * event.loaded / event.total));
    };
    request.onerror = request.ontimeout = request.onabort = () => reject(new Error("Could not confirm the upload."));
    request.onload = () => {
      const result = request.response;
      if (request.status >= 200 && request.status < 300 && typeof result?.submittedAt === "string") {
        resolve(result.submittedAt);
      } else {
        reject(new Error(typeof result?.error === "string" ? result.error : "Could not confirm the upload."));
      }
    };
    request.send(file);
  });
}
