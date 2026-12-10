import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import type { PublicComment } from "@shared/comments";
import { useLanguage } from "@/contexts/LanguageContext";

export default function VisitorCommentsSection() {
  const { t, language } = useLanguage();
  const { data: comments = [], isError } = useQuery<PublicComment[]>({
    queryKey: ["/api/comments"],
    staleTime: 60_000,
  });
  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium" });

  const scrollToContact = () => {
    document.getElementById("contact")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section id="comments" className="bg-white py-20 dark:bg-gray-900">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <h2 className="mb-3 text-3xl font-bold text-primary-900 dark:text-white lg:text-4xl" data-testid="comments-title">
            {t.comments.title}
          </h2>
          <p className="text-lg text-gray-600 dark:text-gray-300">{t.comments.subtitle}</p>
        </div>

        {comments.length === 0 || isError ? (
          <div className="text-center">
            <p className="mb-4 text-gray-500 dark:text-gray-400">{t.comments.empty}</p>
            <button
              type="button"
              onClick={scrollToContact}
              className="rounded-lg bg-blue-600 px-5 py-2 font-medium text-white hover:bg-blue-700"
              data-testid="comments-ask"
            >
              {t.comments.askButton}
            </button>
          </div>
        ) : (
          <ul className="space-y-4">
            {comments.map((comment) => (
              <li key={comment.id} className="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
                <div className="mb-2 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <MessageCircle className="h-4 w-4" />
                  <span className="font-medium">{t.comments.visitorLabel}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={comment.createdAt}>{dateFormat.format(new Date(comment.createdAt))}</time>
                </div>
                <p className="whitespace-pre-line break-words text-gray-800 dark:text-gray-200">{comment.message}</p>
                {comment.reply && (
                  <div className="mt-4 rounded-lg border-l-4 border-blue-500 bg-blue-50 p-4 dark:bg-blue-900/30">
                    <p className="mb-1 text-sm font-semibold text-blue-700 dark:text-blue-300">{t.comments.replyLabel}</p>
                    <p className="whitespace-pre-line break-words text-gray-800 dark:text-gray-200">{comment.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
