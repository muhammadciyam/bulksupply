import { prisma } from "@/lib/prisma";

export type BankDetails = {
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
};

// The shop's bank details for transfers; null when none are set yet.
export async function getBankDetails(): Promise<BankDetails | null> {
  const s = await prisma.appSettings.findUnique({
    where: { id: "singleton" },
    select: { bankName: true, bankAccountName: true, bankAccountNumber: true },
  });
  if (!s?.bankAccountNumber) return null;
  return s;
}
