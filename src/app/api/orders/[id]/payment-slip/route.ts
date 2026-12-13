import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PAYMENT_SLIP_BUCKET, uploadToBucket, removeFromBucket } from "@/lib/supabase-storage";
import { canVerifyPayment, ROLE_LABELS, type StaffRole } from "@/lib/roles";
import { tokenMatches } from "@/lib/checkout-contact";

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

// Who may upload: the logged-in owner, payment staff, or anyone holding the
// order's tracking link (guests, or customers on another device).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await params;
  const order = await prisma.order.findUnique({ where: { id }, include: { paymentSlip: true } });
  if (!order) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const formData = await req.formData();
  const isOwner = !!session?.user && order.userId === session.user.id;
  const isStaffUploader = !!session?.user && canVerifyPayment(session.user.role);
  const hasTrackingLink = tokenMatches(order.trackingToken, String(formData.get("token") ?? ""));
  if (!isOwner && !isStaffUploader && !hasTrackingLink) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (order.status !== "PAYMENT_PROCESSING") {
    return NextResponse.json(
      { error: "This order is not currently awaiting payment" },
      { status: 400 }
    );
  }

  // An online payment is PayPal's record of the money: never overwrite it with a file.
  if (order.paymentSlip?.method === "PAYPAL" && !order.paymentSlip.refundedAt && order.paymentSlip.status !== "REJECTED") {
    return NextResponse.json({ error: "This order was paid with PayPal." }, { status: 400 });
  }

  if (!isStaffUploader && order.paymentSlip?.status === "VERIFIED") {
    return NextResponse.json({ error: "Payment for this order is already verified" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "File must be 5MB or smaller" }, { status: 400 });
  }
  const ext = ALLOWED_TYPES[file.type];
  if (!ext) {
    return NextResponse.json({ error: "Only JPG, PNG, or PDF files are allowed" }, { status: 400 });
  }

  const filePath = `${order.id}.${ext}`;

  if (order.paymentSlip?.filePath && order.paymentSlip.filePath !== filePath) {
    await removeFromBucket(PAYMENT_SLIP_BUCKET, order.paymentSlip.filePath);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  await uploadToBucket(PAYMENT_SLIP_BUCKET, filePath, buffer, file.type);

  // Staff uploading on the customer's behalf (e.g. a counter payment, or a
  // receipt confirmed through the shop's own bank statement) IS the
  // verification — there's no one else left to review it, so this skips
  // straight to VERIFIED instead of leaving it PENDING like a customer's
  // own self-upload does.
  const now = new Date();
  const slipStatus = isStaffUploader && session?.user
    ? {
        status: "VERIFIED" as const,
        verifiedAt: now,
        verifiedBy: `${session.user.name} (${ROLE_LABELS[session.user.role as StaffRole]})`,
        rejectionReason: null,
      }
    : { status: "PENDING" as const, verifiedAt: null, verifiedBy: null, rejectionReason: null };

  await prisma.paymentSlip.upsert({
    where: { orderId: order.id },
    create: {
      orderId: order.id,
      filePath,
      fileName: file.name,
      mimeType: file.type,
      ...slipStatus,
    },
    update: {
      filePath,
      fileName: file.name,
      mimeType: file.type,
      uploadedAt: now,
      // A bank slip replacing a refunded / rejected PayPal attempt.
      method: "BANK_SLIP",
      paypalOrderId: null,
      paypalCaptureId: null,
      paidAmount: null,
      paidCurrency: null,
      refundedAt: null,
      ...slipStatus,
    },
  });

  await prisma.notification.create({
    data: {
      type: "PAYMENT_SLIP_UPLOADED",
      message: isStaffUploader
        ? `Payment slip uploaded and verified by staff for order #${order.orderNumber}`
        : `Payment slip uploaded for order #${order.orderNumber}`,
      orderId: order.id,
    },
  });

  revalidatePath("/account/orders");
  revalidatePath(`/track/${order.orderNumber}`);
  revalidatePath(`/admin/orders/${order.id}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/payments");

  return NextResponse.json({ ok: true });
}
