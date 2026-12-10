import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { QUESTION_MAX_LENGTH, type ContactQuestionInput } from "@shared/comments";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Mail, MapPin, Download, Github, Linkedin } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getTrafficParams } from "@/lib/traffic-source";

type ReplyMode = "anonymous" | "email";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ContactSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [replyMode, setReplyMode] = useState<ReplyMode>("anonymous");
  const [email, setEmail] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [website, setWebsite] = useState("");
  const [formError, setFormError] = useState("");

  const contactMutation = useMutation({
    mutationFn: async (data: ContactQuestionInput) => apiRequest("POST", "/api/contact", data),
    onSuccess: () => {
      toast({
        title: t.contact.successTitle,
        description: t.contact.successDescription,
      });
      setMessage("");
      setEmail("");
      setFormError("");
      void queryClient.invalidateQueries({ queryKey: ["/api/comments"] });
    },
    onError: () => {
      toast({
        title: t.contact.errorTitle,
        description: t.contact.errorDescription,
        variant: "destructive",
      });
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = message.trim();
    const trimmedEmail = replyMode === "email" ? email.trim() : "";

    if (trimmed.length < 3) {
      setFormError(t.contact.questionTooShort);
      return;
    }
    if (replyMode === "email" && !EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError(t.contact.invalidEmail);
      return;
    }

    setFormError("");
    contactMutation.mutate({
      message: trimmed,
      email: trimmedEmail,
      isPublic,
      website,
      analyticsSessionId: getTrafficParams().sessionId,
    });
  };

  const handleDownloadResume = async () => {
    try {
      const trafficParams = getTrafficParams();
      const query = new URLSearchParams(trafficParams).toString();
      const response = await fetch(`/api/resume/download?${query}`);
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'israel-soto-resume.pdf';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        
        toast({
          title: t.contact.resumeSuccessTitle,
          description: t.contact.resumeSuccessDescription,
        });
      } else {
        throw new Error('Download failed');
      }
    } catch (error) {
      toast({
        title: t.contact.resumeErrorTitle,
        description: t.contact.resumeErrorDescription,
        variant: "destructive",
      });
    }
  };

  return (
    <section id="contact" className="py-20 bg-gradient-to-br from-primary-50 to-blue-50 dark:from-gray-800 dark:to-gray-900">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl lg:text-5xl font-bold text-primary-900 dark:text-white mb-4" data-testid="contact-title">
            {t.contact.title}
          </h2>
          <p className="text-xl text-gray-600 dark:text-gray-300 max-w-2xl mx-auto">
            {t.contact.subtitle}
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-12">
          {/* Contact Information */}
          <div>
            <h3 className="text-2xl font-bold text-primary-800 dark:text-blue-400 mb-6">{t.contact.getInTouchTitle}</h3>
            <div className="space-y-6">
              <div className="flex items-center space-x-4" data-testid="contact-email">
                <div className="bg-blue-100 dark:bg-blue-900 p-3 rounded-lg">
                  <Mail className="text-blue-600 dark:text-blue-300 w-6 h-6" />
                </div>
                <div>
                  <div className="font-medium text-primary-800 dark:text-blue-400">{t.contact.emailLabel}</div>
                  <a href="mailto:israel.soto@muuyal.tech" className="text-gray-600 hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400" data-testid="contact-email-link">
                    israel.soto@muuyal.tech
                  </a>
                </div>
              </div>
              <div className="flex items-center space-x-4" data-testid="contact-linkedin">
                <div className="bg-blue-100 dark:bg-blue-900 p-3 rounded-lg">
                  <Linkedin className="text-blue-600 dark:text-blue-300 w-6 h-6" />
                </div>
                <div>
                  <div className="font-medium text-primary-800 dark:text-blue-400">{t.contact.linkedinLabel}</div>
                  <a href="https://www.linkedin.com/in/israel-soto-923649b8/" target="_blank" rel="noopener noreferrer" className="text-gray-600 hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400" data-testid="contact-linkedin-link">
                    linkedin.com/in/israel-soto-923649b8
                  </a>
                </div>
              </div>
              <div className="flex items-center space-x-4" data-testid="contact-github">
                <div className="bg-blue-100 dark:bg-blue-900 p-3 rounded-lg">
                  <Github className="text-blue-600 dark:text-blue-300 w-6 h-6" />
                </div>
                <div>
                  <div className="font-medium text-primary-800 dark:text-blue-400">{t.contact.githubLabel}</div>
                  <a href="https://github.com/isoto-muuyal" target="_blank" rel="noopener noreferrer" className="text-gray-600 hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400" data-testid="contact-github-link">
                    github.com/isoto-muuyal
                  </a>
                </div>
              </div>
              <div className="flex items-center space-x-4" data-testid="contact-location">
                <div className="bg-blue-100 dark:bg-blue-900 p-3 rounded-lg">
                  <MapPin className="text-blue-600 dark:text-blue-300 w-6 h-6" />
                </div>
                <div>
                  <div className="font-medium text-primary-800 dark:text-blue-400">{t.contact.locationLabel}</div>
                  <div className="text-gray-600 dark:text-gray-300">{t.contact.locationValue}</div>
                </div>
              </div>
            </div>

            {/* Resume Download */}
            <div className="mt-8 p-6 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700">
              <h4 className="text-lg font-semibold text-primary-800 dark:text-blue-400 mb-3">{t.contact.resumeTitle}</h4>
              <p className="text-gray-600 dark:text-gray-300 mb-4">{t.contact.resumeDescription}</p>
              <Button
                onClick={handleDownloadResume}
                className="inline-flex items-center space-x-2"
                data-testid="button-download-resume"
              >
                <Download className="w-4 h-4" />
                <span>{t.contact.downloadResume}</span>
              </Button>
            </div>
          </div>

          {/* Contact Form */}
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-lg border border-gray-200 dark:border-gray-700">
            <h3 className="text-2xl font-bold text-primary-800 dark:text-blue-400 mb-6">{t.contact.sendMessageTitle}</h3>
            <form onSubmit={onSubmit} className="space-y-5" noValidate>
              <label className="block">
                <span className="sr-only">{t.contact.questionLabel}</span>
                <Textarea
                  rows={5}
                  maxLength={QUESTION_MAX_LENGTH}
                  placeholder={t.contact.questionPlaceholder}
                  className="resize-none"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  data-testid="textarea-message"
                  required
                />
              </label>

              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t.contact.replyModeLabel}
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {(["anonymous", "email"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setReplyMode(mode)}
                      aria-pressed={replyMode === mode}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                        replyMode === mode
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-900/40 dark:text-blue-300"
                          : "border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                      }`}
                      data-testid={`contact-reply-${mode}`}
                    >
                      {mode === "anonymous" ? t.contact.anonymousOption : t.contact.emailOption}
                    </button>
                  ))}
                </div>
                {replyMode === "email" ? (
                  <Input
                    type="email"
                    autoComplete="email"
                    placeholder={t.contact.emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    data-testid="input-email"
                  />
                ) : (
                  <p className="text-xs text-gray-500 dark:text-gray-400">{t.contact.anonymousHint}</p>
                )}
              </fieldset>

              <label className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-gray-300"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  data-testid="checkbox-public"
                />
                <span>{t.contact.publicConsentLabel}</span>
              </label>

              {/* Honeypot: hidden from people, often filled by spam bots. */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                aria-hidden="true"
              />

              {formError && <p className="text-sm text-red-600">{formError}</p>}

              <Button
                type="submit"
                className="w-full"
                disabled={contactMutation.isPending}
                data-testid="button-send-message"
              >
                {contactMutation.isPending ? t.contact.sendingButton : t.contact.sendButton}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
