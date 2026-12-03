# frozen_string_literal: true

module HetznerSignupGate
  RULE_TEXT = 'User sign-up is only allowed from a genuine Hetzner IP address.'

  private

  def require_hetzner_signup_ip
    return if request.headers['X-Hetzner-Signup-Allowed'] == '1'

    if is_a?(Api::BaseController)
      render json: { error: RULE_TEXT }, status: :forbidden
    else
      render plain: RULE_TEXT, status: :forbidden
    end
  end
end

Rails.application.config.to_prepare do
  [Auth::RegistrationsController, Api::V1::AccountsController].each do |controller|
    controller.include(HetznerSignupGate)
    controller.prepend_before_action(:require_hetzner_signup_ip, only: :create)
  end
end
