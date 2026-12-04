// The page tests read the component library's development class names, which it settles once on load from NODE_ENV:
// pinned here, before any test file loads it, whatever the shell running them sets
process.env.NODE_ENV = 'development';
