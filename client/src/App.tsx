import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import NotFound from "./pages/NotFound";
import Home from "./pages/Home";
import Blog from "./pages/Blog";
import BlogPostPage from "./pages/BlogPost";
import Events from "./pages/Events";
import EventDetail from "./pages/EventDetail";
import Contact from "./pages/Contact";
import Admin from "./pages/Admin";

function Router() {
  return <Switch>
    <Route path="/" component={Home} />
    <Route path="/blog" component={Blog} />
    <Route path="/blog/:slug" component={BlogPostPage} />
    <Route path="/etkinlikler" component={Events} />
    <Route path="/etkinlikler/:slug" component={EventDetail} />
    <Route path="/iletisim" component={Contact} />
    <Route path="/moto" component={Admin} />
    <Route path="/404" component={NotFound} />
    <Route component={NotFound} />
  </Switch>;
}

export default function App() {
  return <ErrorBoundary>
    <ThemeProvider defaultTheme="light">
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </ThemeProvider>
  </ErrorBoundary>;
}
