import {integer,text,sqliteTable} from "drizzle-orm/sqlite-core"; export const trips=sqliteTable("trips",{id:text("id").primaryKey(),rev:integer("rev").notNull(),body:text("body").notNull()})
export const records=sqliteTable("records",{id:text("id").primaryKey(),body:text("body").notNull()})
export const log=sqliteTable("log",{id:integer("id").primaryKey(),stamp:text("stamp").notNull(),action:text("action").notNull(),body:text("body").notNull()})
