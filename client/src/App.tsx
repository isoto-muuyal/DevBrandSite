import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { SiteContentProvider } from "@/contexts/SiteContentContext";
import Home from "@/pages/home";
import BlogPage from "@/pages/blog";
import BlogEntryPage from "@/pages/blog-entry";
import AdminPage from "@/pages/admin";
import NotFound from "@/pages/not-found";
import VisitTracker from "@/components/visit-tracker";

function Router() {
  return (
    <>
      <VisitTracker />
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/blog" component={BlogPage} />
        <Route path="/blog/:slug" component={BlogEntryPage} />
        <Route path="/admin" component={AdminPage} />
        <Route component={NotFound} />
      </Switch>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <SiteContentProvider>
          <LanguageProvider>
            <TooltipProvider>
              <Toaster />
              <Router />
            </TooltipProvider>
          </LanguageProvider>
        </SiteContentProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
