<?php

namespace App\Enums;

enum MailTemplateKey: string
{
    case CreatorRegistered = 'creator.registered';
    case CreatorApproved = 'creator.approved';
    case CreatorRejected = 'creator.rejected';
    case CampaignOpportunity = 'campaign.opportunity';
    case CampaignInvitation = 'campaign.invitation';
    case CampaignApplicationReceived = 'campaign.application_received';
    case CampaignApplicationApproved = 'campaign.application_approved';
    case CampaignApplicationRejected = 'campaign.application_rejected';
    case DemandAssigned = 'demand.assigned';
    case DemandReminder = 'demand.reminder';
    case CampaignDeliveryOverdue = 'campaign.delivery_overdue';
    case PostDayReminder = 'demand.post_day';
    case DeliveryRevisionRequested = 'delivery.revision_requested';
    case DeliveryApproved = 'delivery.approved';
    case DemandUpdated = 'demand.updated';
    case CompanyRegistered = 'company.registered';
    case CompanyApproved = 'company.approved';
    case CompanyRejected = 'company.rejected';
    case CampaignCreatorApplied = 'campaign.creator_applied';
    case DeliverySubmitted = 'delivery.submitted';
    case DeliveryPendingReviewReminder = 'delivery.pending_review_reminder';
    case CampaignPublished = 'campaign.published';
    case AdminCreatorPending = 'admin.creator_pending';
    case AdminCompanyPending = 'admin.company_pending';
    case AdminCampaignPending = 'admin.campaign_pending';
    case AdminDeliveryStuck = 'admin.delivery_stuck';
    case AdminDemandOverdue = 'admin.demand_overdue';
    case AdminCampaignStartingEmpty = 'admin.campaign_starting_empty';
    case AdminSendFailed = 'admin.send_failed';
    case AdminFailureVolume = 'admin.failure_volume';
    case PasswordReset = 'auth.password_reset';
    case TwoFactorCode = 'auth.two_factor';
    case InvoiceDue = 'finance.invoice_due';
    case InvoiceOverdue = 'finance.invoice_overdue';
    case InvoiceSubmitted = 'finance.invoice_submitted';
    case InvoiceRejected = 'finance.invoice_rejected';
    case PaymentReleased = 'finance.payment_released';
    case PaymentReleasedWithoutInvoice = 'finance.payment_released_without_invoice';
    case BarterDelivered = 'barter.delivered';
    case CouponIncompleteName = 'coupon.incomplete_name';
    case ConversationStarted = 'conversation.started';
    case ConversationReplied = 'conversation.replied';
    case ConversationClosed = 'conversation.closed';

    /**
     * Convites e oportunidades de campanha. O cron drena essa fila com teto próprio,
     * separado de push e dos demais e-mails.
     */
    public const CAMPAIGN_QUEUE = 'mail';

    public function audience(): MailTemplateAudience
    {
        return match ($this) {
            self::CompanyRegistered,
            self::CompanyApproved,
            self::CompanyRejected,
            self::CampaignCreatorApplied,
            self::DeliverySubmitted,
            self::DeliveryPendingReviewReminder,
            self::CampaignPublished,
            self::InvoiceSubmitted => MailTemplateAudience::Company,
            self::AdminCreatorPending,
            self::AdminCompanyPending,
            self::AdminCampaignPending,
            self::AdminDeliveryStuck,
            self::AdminDemandOverdue,
            self::AdminCampaignStartingEmpty,
            self::AdminSendFailed,
            self::AdminFailureVolume => MailTemplateAudience::Admin,
            default => MailTemplateAudience::Creator,
        };
    }

    public function category(): MailTemplateCategory
    {
        return match ($this) {
            self::CampaignOpportunity => MailTemplateCategory::Opportunity,
            self::DemandReminder, self::CampaignDeliveryOverdue, self::PostDayReminder, self::DeliveryPendingReviewReminder, self::InvoiceDue, self::InvoiceOverdue => MailTemplateCategory::Reminder,
            self::AdminDeliveryStuck,
            self::AdminDemandOverdue,
            self::AdminCampaignStartingEmpty,
            self::AdminFailureVolume => MailTemplateCategory::Digest,
            default => MailTemplateCategory::Operational,
        };
    }

    public function preferenceFlag(): ?string
    {
        return match ($this) {
            self::CampaignOpportunity => 'opportunities',
            self::DemandReminder, self::CampaignDeliveryOverdue, self::PostDayReminder, self::DeliveryPendingReviewReminder => 'deadline_reminders',
            self::CampaignCreatorApplied, self::CampaignPublished => 'campaign_updates',
            default => null,
        };
    }

    public function isOptional(): bool
    {
        return $this->preferenceFlag() !== null;
    }

    public function isAuthPriority(): bool
    {
        return match ($this) {
            self::PasswordReset, self::TwoFactorCode => true,
            default => false,
        };
    }

    public function sendsImmediately(): bool
    {
        return match ($this) {
            self::PasswordReset,
            self::TwoFactorCode,
            self::CreatorRegistered,
            self::CompanyRegistered,
            self::ConversationStarted,
            self::ConversationReplied,
            self::ConversationClosed => true,
            default => false,
        };
    }

    public function queueName(): string
    {
        if ($this->isAuthPriority()) {
            return 'high';
        }

        return match ($this) {
            self::CampaignOpportunity, self::CampaignInvitation => self::CAMPAIGN_QUEUE,
            default => 'default',
        };
    }

    /**
     * Optional flags that may suppress this template. Operational keys with null cannot be disabled.
     *
     * @return list<string>
     */
    public function requiredVariables(): array
    {
        return match ($this) {
            self::CreatorRegistered => ['link_cadastro'],
            self::CreatorApproved => ['link_plataforma'],
            self::CreatorRejected => ['link_cadastro'],
            self::CampaignOpportunity,
            self::CampaignInvitation,
            self::CampaignApplicationReceived,
            self::CampaignApplicationApproved,
            self::CampaignApplicationRejected,
            self::CampaignPublished,
            self::CampaignCreatorApplied => ['link_campanha'],
            self::DemandAssigned,
            self::DemandReminder,
            self::CampaignDeliveryOverdue,
            self::PostDayReminder,
            self::DeliveryRevisionRequested,
            self::DeliveryApproved,
            self::DemandUpdated,
            self::DeliverySubmitted,
            self::DeliveryPendingReviewReminder => ['link_demanda'],
            self::CompanyRegistered,
            self::CompanyApproved,
            self::CompanyRejected => ['link_plataforma'],
            self::PasswordReset => ['link_plataforma'],
            self::TwoFactorCode => ['codigo'],
            self::InvoiceDue, self::InvoiceOverdue => ['link_plataforma', 'data_limite', 'nome_campanha'],
            self::InvoiceRejected => ['link_plataforma', 'motivo_reprovacao'],
            self::PaymentReleased, self::PaymentReleasedWithoutInvoice => ['link_plataforma', 'data_pagamento'],
            self::BarterDelivered => ['nome_campanha', 'codigo_rastreio', 'link_campanha'],
            self::CouponIncompleteName => ['codigo'],
            default => ['link_plataforma'],
        };
    }

    /**
     * @return list<string>
     */
    public function highlightKeys(): array
    {
        return match ($this) {
            self::CampaignOpportunity, self::CampaignInvitation => ['nome_empresa', 'nome_campanha', 'data_limite', 'valor_campanha'],
            self::CampaignApplicationApproved => ['nome_campanha', 'nome_empresa', 'data_entrega'],
            self::DemandAssigned => ['nome_campanha', 'nome_empresa', 'nome_demanda', 'data_entrega', 'valor_campanha'],
            self::DemandReminder => ['nome_demanda', 'data_limite'],
            self::CampaignDeliveryOverdue => ['nome_campanha', 'data_limite'],
            self::PostDayReminder => ['nome_demanda', 'data_postagem'],
            self::DeliveryRevisionRequested => ['nome_campanha', 'nome_demanda', 'solicitacao_modificacao', 'data_limite'],
            self::DemandUpdated => ['nome_demanda', 'data_limite', 'motivo_reprovacao'],
            self::CampaignCreatorApplied => ['nome_criador', 'nome_campanha'],
            self::DeliverySubmitted => ['nome_criador', 'nome_campanha', 'nome_demanda', 'data_entrega'],
            self::CampaignPublished => ['nome_campanha', 'data_limite'],
            self::CreatorRejected => ['motivo_reprovacao'],
            self::CampaignApplicationRejected => ['nome_campanha'],
            self::TwoFactorCode => ['codigo'],
            self::InvoiceDue, self::InvoiceOverdue => ['nome_campanha', 'nome_empresa', 'data_limite', 'valor_campanha'],
            self::InvoiceSubmitted => ['nome_criador', 'nome_campanha', 'valor_campanha'],
            self::InvoiceRejected => ['nome_campanha', 'motivo_reprovacao'],
            self::PaymentReleased, self::PaymentReleasedWithoutInvoice => ['nome_campanha', 'valor_campanha', 'data_pagamento'],
            self::BarterDelivered => ['nome_criador', 'nome_campanha', 'codigo_rastreio'],
            self::CouponIncompleteName => ['codigo', 'motivo_reprovacao'],
            self::ConversationStarted => ['assunto', 'nome_trabalho'],
            self::ConversationReplied => ['assunto', 'nome_remetente'],
            self::ConversationClosed => ['assunto', 'nome_remetente', 'motivo'],
            default => [],
        };
    }

    /**
     * @return list<int>
     */
    public function defaultReminderOffsets(): array
    {
        return match ($this) {
            self::DemandReminder, self::DeliveryPendingReviewReminder => [3, 1, 0, -1],
            self::InvoiceDue => [3, 1, 0],
            self::PostDayReminder => [0],
            default => [],
        };
    }
}
