import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/checkout-contact";

export async function POST(req: Request) {
  const body = await req.json();
  const firstName = (body.firstName as string | undefined)?.trim();
  const lastName = (body.lastName as string | undefined)?.trim();
  const email = (body.email as string | undefined)?.trim().toLowerCase();
  const phone = body.phone ? normalizePhone(String(body.phone)) : undefined;
  const password = body.password as string | undefined;
  const businessName = (body.businessName as string | undefined)?.trim();
  const businessType = (body.businessType as string | undefined)?.trim() || "BUSINESS";
  const businessLocation = (body.businessLocation as string | undefined)?.trim();

  if (!firstName || !lastName || !email || !phone || !password) {
    return NextResponse.json({ error: "All fields are required" }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json(
      { error: "Password must be at least 6 characters" },
      { status: 400 }
    );
  }

  const matches = await prisma.user.findMany({
    where: { OR: [{ email }, { phone }] },
  });
  // A guest who ordered without an account can register with the same phone
  // or email: their guest record becomes the account and keeps its orders.
  const guest = matches.length === 1 && matches[0].isGuest ? matches[0] : null;
  if (matches.length > 0 && !guest) {
    return NextResponse.json(
      { error: "An account with this email or phone already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const accounts =
    businessName && businessLocation
      ? { create: { name: businessName, type: businessType, location: businessLocation } }
      : undefined;
  const data = { firstName, lastName, email, phone, passwordHash, accounts };
  const user = guest
    ? await prisma.user.update({ where: { id: guest.id }, data: { ...data, isGuest: false } })
    : await prisma.user.create({ data });

  return NextResponse.json({ id: user.id, email: user.email });
}
