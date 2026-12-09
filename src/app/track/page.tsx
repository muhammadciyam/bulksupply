import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { TrackLookupForm } from "./TrackLookupForm";

export const metadata: Metadata = { title: "Track your order" };

// Lets anyone (guests included) check order status with an order number,
// phone or email; full details need the private link (emailed on request).
export default async function TrackLookupPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  return (
    <div className="flex flex-col min-h-screen pb-16 md:pb-0">
      <Header />
      <main className="max-w-md mx-auto w-full px-4 py-10 flex-1">
        <div className="bg-white border border-gray-200 rounded-lg p-6 sm:p-8">
          <h1 className="text-xl font-bold text-brand-navy">Track your order</h1>
          <p className="text-sm text-gray-500 mt-1 mb-5">
            Enter your order number, phone number or email to see your order status. No account needed.
          </p>
          <TrackLookupForm defaultOrder={order ?? ""} />
        </div>
      </main>
    </div>
  );
}
