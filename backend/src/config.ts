export const config = {
  supabaseUrl: process.env.SUPABASE_URL!,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY!,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET!,
  stripePriceId: process.env.STRIPE_PRICE_ID!, // price_1P...
  frontendUrl: process.env.FRONTEND_URL!,
  nodeEnv: process.env.NODE_ENV || 'development',
  port: process.env.PORT ? parseInt(process.env.PORT) : 3001,
  openaiApiKey: process.env.OPENAI_API_KEY!,
};