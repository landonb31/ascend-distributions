import { FAQ_ITEMS } from "@/lib/constants";

export const metadata = { title: "FAQ" };

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-20">
      <h1 className="text-4xl font-semibold tracking-tight">FAQ</h1>
      <p className="mt-3 text-zinc-500">Answers about ASCEND and ASCEND Systems LLC.</p>
      <div className="mt-10 space-y-4">
        {FAQ_ITEMS.map((item) => (
          <div key={item.question} className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-5">
            <h2 className="font-medium text-zinc-100">{item.question}</h2>
            <p className="mt-2 text-sm text-zinc-500 leading-relaxed">{item.answer}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
